import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { setDefaultResultOrder } from 'node:dns';
import { SocksProxyAgent } from 'socks-proxy-agent';

/**
 * SpearUC blocks the production VPS IP at the network level. SMS calls go
 * through an SSH SOCKS tunnel to the office VPS, which can reach SpearUC.
 * The office VPS only sees encrypted TLS traffic; the API code stays here.
 * Override with SMS_API_URL / SMS_SOCKS_PROXY if the tunnel changes.
 *
 * Local dev machines are not IP-blocked and have no tunnel, so set
 * SMS_SOCKS_PROXY to "direct" (or leave it empty) to call SpearUC directly.
 */
const DEFAULT_SMS_API_URL =
  'https://login4.spearuc.com/MOBILE_APPS_API/sms_api.php';

const DEFAULT_SOCKS_PROXY = 'socks5://127.0.0.1:1080';
const SMS_TIMEOUT_MS = 10_000;

// Values of SMS_SOCKS_PROXY that mean "skip the tunnel and call SpearUC
// directly". Anything else is treated as a proxy URL.
const DIRECT_PROXY_VALUES = new Set(['', 'none', 'off', 'direct', 'false']);

// The production host has no IPv6 route. Prefer IPv4 so the SOCKS agent does
// not hand an unreachable AAAA address to the tunnel.
setDefaultResultOrder('ipv4first');

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  private readonly authKey: string;
  private readonly sender: string;
  private readonly templateId: string;
  private readonly apiUrl: string;
  private readonly socksAgent?: SocksProxyAgent;

  constructor(private readonly config: ConfigService) {
    this.authKey = this.config.get<string>('SMS_AUTH_KEY') ?? '';
    this.sender = this.config.get<string>('SMS_SENDER_ID') ?? '';
    this.templateId = this.config.get<string>('SMS_TEMPLATE_ID') ?? '';
    this.apiUrl = this.config.get<string>('SMS_API_URL') ?? DEFAULT_SMS_API_URL;

    const proxyUrl = (
      this.config.get<string>('SMS_SOCKS_PROXY') ?? DEFAULT_SOCKS_PROXY
    ).trim();

    if (DIRECT_PROXY_VALUES.has(proxyUrl.toLowerCase())) {
      this.socksAgent = undefined;
      this.logger.log('SMS calls go direct (SOCKS tunnel disabled)');
    } else {
      this.socksAgent = new SocksProxyAgent(proxyUrl);
      this.logger.log(`SMS calls go through SOCKS proxy ${proxyUrl}`);
    }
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
        // `proxy: false` stops axios from picking up HTTP(S)_PROXY env vars
        // when we are deliberately calling SpearUC directly.
        ...(this.socksAgent
          ? { httpsAgent: this.socksAgent }
          : { proxy: false as const }),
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

      if (
        this.socksAgent &&
        (error as { code?: string })?.code === 'ECONNREFUSED'
      ) {
        this.logger.error(
          'SOCKS tunnel is not reachable. Start it, or set SMS_SOCKS_PROXY="direct" for local dev.',
        );
      }

      return false;
    }
  }
}
