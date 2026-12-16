import { compareString, hashString } from '../../lib/utils';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ActivityLoggerService } from '../activity/activity-logger.service';
import {
  IWithTransactionClient,
  PrismaService,
} from '../prisma/prisma.service';
import { RbacService } from '../rbac/services/rbac.service';
import { LoginDto } from './dto/login.dto';
import { SignupDto } from './dto/signup.dto';
import { TokenService } from '../token/token.service';
import { MailService } from '../mail/mail.service';
import { SmsService } from '../sms/sms.service';
import dayjs from '../../lib/custom-dayjs';
import { ResetPasswordDto } from './dto/password.dto';
import { randomInt } from 'crypto';

interface IResetPassword extends IWithTransactionClient {
  data: ResetPasswordDto;
  id: string;
  is_owner?: boolean;
}

interface ISendEmailAfterSignup {
  email: string;
  id: string;
  resending?: boolean;
}

export interface GoogleUserProfile {
  email: string;
  googleId: string;
  firstName?: string;
  lastName?: string;
}

const OTP_TTL_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 3;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private tokenService: TokenService,
    private mailService: MailService,
    private smsService: SmsService,
    private readonly rbacService: RbacService,
    private readonly activityLogger: ActivityLoggerService,
  ) {}

  private async ensureCustomerRole() {
    return this.prisma.role.upsert({
      where: { code: 'customer' },
      create: {
        code: 'customer',
        name: 'Customer',
        description: 'Customer',
        is_system_role: true,
        is_active: true,
      },
      update: { is_active: true },
    });
  }

  /** Repair accounts created before RBAC seeding (no active role). */
  private async ensureCustomerRoleForUser(
    userId: string,
    roles: string[],
  ): Promise<string[]> {
    if (roles.length > 0) return roles;
    const customerRole = await this.ensureCustomerRole();
    await this.prisma.userRole.upsert({
      where: {
        user_id_role_id: { user_id: userId, role_id: customerRole.id },
      },
      create: { user_id: userId, role_id: customerRole.id },
      update: {},
    });
    return this.rbacService.getRolesForUser(userId);
  }

  async findUserByEmail(email: string) {
    return await this.prisma.user.findUnique({
      where: { email },
      include: {
        avatar: {
          select: this.prisma.getFileSelection()
        },
        user_roles: {
          select: { role: true }
        }
      },
    });
  }

  async findUserById(id: string) {
    return await this.prisma.user.findUnique({
      where: { id },
      include: { avatar: { select: this.prisma.getFileSelection() } },
    });
  }

  async createUser(data: SignupDto) {
    const { credentials, ...rest } = data;
    credentials.password = await hashString(credentials.password);
    const customerRole = await this.ensureCustomerRole();
    const user = await this.prisma.user.create({
      data: {
        ...rest,
        credentials: {
          create: credentials,
        },
        ...(customerRole && {
          user_roles: {
            create: { role_id: customerRole.id },
          },
        }),
      },
      select: {
        id: true,
        email: true,
      },
    });
    return user;
  }

  async sendEmailAfterSignup({ email, id, resending }: ISendEmailAfterSignup) {
    const token = this.tokenService.generateToken(
      { id, email: email },
      { expiresIn: '1d' },
    );
    const href = `verify-email?token=${token}&email=${email}`;
    const bodyHTML = resending
      ? `
        Greetings from Akku ka chasma. We are glad that you chose us. This email is sent to you by request; igonre this email if you didn't requested.
        `
      : `
                Greetings from Akku ka chasma. We are glad that you chose us. Please verify your account to access the website.
        `;

    await this.mailService.sendEmail({
      to: email,
      body: bodyHTML,
      closure: 'Thanks and regards',
      ctaLabel: 'Click to verify',
      href: href,
      subject: 'Account Email Verification',
      template_name: 'primary',
    });
  }

  async verifyEmail(email: string, user_id: string) {
    await this.prisma.user.update({
      where: { id: user_id, email },
      data: { email_verified: dayjs().format() },
    });
  }

  async getValidUser(loginDto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: loginDto.email },
      include: { credentials: true },
    });

    if (!user) {
      this.activityLogger.logWarning(
        'Auth: login failed - invalid credentials',
        `No user found for email: ${loginDto.email}`,
        { source: 'auth', email: loginDto.email },
      );
      throw new BadRequestException('Invalid credentials');
    }

    if (user.deleted_at) {
      this.activityLogger.logWarning(
        'Auth: login blocked - account deleted',
        `Blocked account attempted login: ${user.email}`,
        { source: 'auth', user_id: user.id },
      );
      throw new BadRequestException({
        success: false,
        message: 'Your account has been blocked by the administrator.',
      });
    }

    let roles = await this.rbacService.getRolesForUser(user.id);
    roles = await this.ensureCustomerRoleForUser(user.id, roles);
    const isAdmin = roles.includes('admin');
    if (!isAdmin && !user.email_verified) {
      this.activityLogger.logWarning(
        'Auth: login blocked - email not verified',
        `Unverified email attempted login: ${user.email}`,
        { source: 'auth', user_id: user.id },
      );
      throw new BadRequestException({
        success: false,
        message:
          'Please verify your email by following the link sent to you at your email address.',
      });
    }

    const passwordCorrect = await compareString(
      loginDto.password,
      user.credentials.password,
    );

    if (!passwordCorrect) {
      this.activityLogger.logWarning(
        'Auth: login failed - wrong password',
        `Invalid password for: ${user.email}`,
        { source: 'auth', user_id: user.id },
      );
      throw new BadRequestException('Invalid credentials');
    }

    const { credentials: _, ...rest } = user;
    return { ...rest, roles };
  }

  async resetPassword({ data, id, prisma }: IResetPassword) {
    const PRISMA = prisma || this.prisma;
    await PRISMA.credential.update({
      where: { user_id: id },
      data: {
        password: await hashString(data.new_password),
      },
    });
  }

  async validateGoogleUser(profile: GoogleUserProfile) {
    if (!profile.email) {
      throw new BadRequestException('Google account email is required');
    }

    let user = await this.prisma.user.findUnique({
      where: { email: profile.email },
    });

    if (!user) {
      const customerRole = await this.ensureCustomerRole();
      const fullName = [profile.firstName, profile.lastName]
        .filter(Boolean)
        .join(' ')
        .trim();

      user = await this.prisma.user.create({
        data: {
          email: profile.email,
          name: fullName || profile.email.split('@')[0] || 'Google User',
          agree_t_and_c: true,
          email_verified: dayjs().format(),
          ...(customerRole && {
            user_roles: {
              create: { role_id: customerRole.id },
            },
          }),
        },
      });
    }

    if (user.deleted_at) {
      throw new BadRequestException({
        success: false,
        message: 'Your account has been blocked by the administrator.',
      });
    }

    let roles = await this.rbacService.getRolesForUser(user.id);
    roles = await this.ensureCustomerRoleForUser(user.id, roles);
    return { ...user, roles };
  }

  // ─── Phone OTP Auth ───────────────────────────────────────────────────────

  async sendPhoneOtp(phoneNumber: string): Promise<{ message: string }> {
    // Check if user exists and is not deleted
    const existingUser = await this.prisma.user.findUnique({
      where: { phone_number: phoneNumber },
    });
    if (existingUser?.deleted_at) {
      throw new BadRequestException({
        success: false,
        message: 'Your account has been blocked by the administrator.',
      });
    }

    const otp = String(randomInt(100000, 999999));
    const otpHash = await hashString(otp);
    const expiresAt = dayjs().add(OTP_TTL_MINUTES, 'minute').toDate();

    // Upsert OTP record (one active OTP per phone number)
    await this.prisma.phoneOtp.upsert({
      where: { phone_number: phoneNumber },
      create: { phone_number: phoneNumber, otp_hash: otpHash, expires_at: expiresAt, attempts: 0 },
      update: { otp_hash: otpHash, expires_at: expiresAt, attempts: 0 },
    });

    const sent = await this.smsService.sendOtp(phoneNumber, otp);
    if (!sent) {
      throw new BadRequestException({
        success: false,
        message: 'Failed to send OTP. Please try again.',
      });
    }

    return { message: `OTP sent to ${phoneNumber}. Valid for ${OTP_TTL_MINUTES} minutes.` };
  }

  async verifyPhoneOtp(
    phoneNumber: string,
    otp: string,
  ): Promise<{ user: any; roles: string[] }> {
    const record = await this.prisma.phoneOtp.findUnique({
      where: { phone_number: phoneNumber },
    });

    if (!record) {
      throw new BadRequestException({ success: false, message: 'OTP not found. Please request a new OTP.' });
    }

    if (dayjs().isAfter(dayjs(record.expires_at))) {
      await this.prisma.phoneOtp.delete({ where: { phone_number: phoneNumber } });
      throw new BadRequestException({ success: false, message: 'OTP has expired. Please request a new OTP.' });
    }

    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      await this.prisma.phoneOtp.delete({ where: { phone_number: phoneNumber } });
      throw new BadRequestException({ success: false, message: 'Too many incorrect attempts. Please request a new OTP.' });
    }

    const isValid = await compareString(otp, record.otp_hash);
    if (!isValid) {
      await this.prisma.phoneOtp.update({
        where: { phone_number: phoneNumber },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException({ success: false, message: 'Invalid OTP.' });
    }

    // OTP verified — delete record
    await this.prisma.phoneOtp.delete({ where: { phone_number: phoneNumber } });

    // Find or create user
    const customerRole = await this.ensureCustomerRole();

    let user = await this.prisma.user.findUnique({ where: { phone_number: phoneNumber } });
    if (!user) {
      const placeholderEmail = `phone_${phoneNumber}@phone.akkukachasma.com`;
      user = await this.prisma.user.create({
        data: {
          phone_number: phoneNumber,
          email: placeholderEmail,
          name: phoneNumber,
          agree_t_and_c: true,
          phone_verified: dayjs().toDate(),
          email_verified: dayjs().toDate(),
          ...(customerRole && {
            user_roles: { create: { role_id: customerRole.id } },
          }),
        },
      });
    } else {
      // Mark phone as verified
      user = await this.prisma.user.update({
        where: { phone_number: phoneNumber },
        data: { phone_verified: dayjs().toDate() },
      });
    }

    let roles = await this.rbacService.getRolesForUser(user.id);
    roles = await this.ensureCustomerRoleForUser(user.id, roles);
    return { user, roles };
  }
}
