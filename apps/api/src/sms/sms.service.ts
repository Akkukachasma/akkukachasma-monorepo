import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Agent as HttpAgent } from 'node:http';
import { Agent as HttpsAgent } from 'node:https';

/**
 * SpearUC blocks the production VPS IP at the network level, so SMS calls are
 * relayed through a small VPS that can reach login4.spearuc.com.
 * Override with SMS_API_URL if the relay changes.
 */
const DEFAULT_SMS_API_URL =
  'http://210.79.129.163:8090/MOBILE_APPS_API/sms_api.php';

const SMS_TIMEOUT_MS = 10_000;

// The production host has no IPv6 route; force IPv4 so Node does not waste
// time on an AAAA attempt before falling back.
const ipv4Agent = new HttpAgent({ family: 4 });
const ipv4SecureAgent = new HttpsAgent({ family: 4 });

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  private readonly authKey: string;
  private readonly sender: string;
  private readonly templateId: string;
  private readonly apiUrl: string;

  constructor(private readonly config: ConfigService) {
    this.authKey = this.config.get<string>('SMS_AUTH_KEY') ?? '';
    this.sender = this.config.get<string>('SMS_SENDER_ID') ?? '';
    this.templateId = this.config.get<string>('SMS_TEMPLATE_ID') ?? '';
    this.apiUrl = this.config.get<string>('SMS_API_URL') ?? DEFAULT_SMS_API_URL;
  }

  async sendOtp(phoneNumber: string, otp: string): Promise<boolean> {
    const smsText = `Dear Customer ${otp} is your OTP for https://akkukachasma.com/signup verification. Please do not share your OTP - Akku ka chasma`;

    try {
      const response = await axios.get(this.apiUrl, {
        params: {
          type: 'smsquicksend',
          authKey: this.authKey,
          sender: this.sender,
          to_mobileno: phoneNumber,
          sms_text: smsText,
          t_id: this.templateId,
        },
        timeout: SMS_TIMEOUT_MS,
        httpAgent: ipv4Agent,
        httpsAgent: ipv4SecureAgent,
      });

      // SpearUC returns HTTP 200 with {"status":"error"} for auth/IP errors.
      if (response.data?.status === 'error') {
        this.logger.error(
          `SMS API rejected OTP to ${phoneNumber} | ${response.data.status_id}: ${response.data.Message}`,
        );
        return false;
      }

      this.logger.log(
        `OTP SMS sent to ${phoneNumber} | Response: ${JSON.stringify(response.data)}`,
      );
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to send OTP SMS to ${phoneNumber}`,
        error instanceof Error ? error.stack : error,
      );
      return false;
    }
  }
}
