import dotenv from 'dotenv';
dotenv.config();

/** Every business rule and credential is read from the environment (or the PlatformSetting
 * collection at runtime). Nothing is hardcoded. Blank values mean "not configured yet". */
const str = (k: string, d = '') => (process.env[k] ?? d).trim();
const num = (k: string, d: number) => {
  const v = process.env[k];
  return v === undefined || v === '' ? d : Number(v);
};

export const env = {
  nodeEnv: str('NODE_ENV', 'development'),
  port: num('PORT', 4000),
  clientUrl: str('CLIENT_URL', 'http://localhost:5173'),
  mongoUri: str('MONGODB_URI', 'mongodb://127.0.0.1:27017/ecommerce'),
  jwtAccessSecret: str('JWT_ACCESS_SECRET', 'dev-only-access-secret-change-me'),
  jwtRefreshSecret: str('JWT_REFRESH_SECRET', 'dev-only-refresh-secret-change-me'),
  jwtExpiration: str('JWT_EXPIRATION', '15m'),
  refreshExpirationDays: num('JWT_REFRESH_EXPIRATION_DAYS', 30),
  cookieSecure: str('COOKIE_SECURE', 'false') === 'true',
  store: {
    name: str('STORE_NAME', 'Aurum Market'),
    logo: str('STORE_LOGO'),
    description: str('STORE_DESCRIPTION', 'Multi-vendor marketplace'),
    address: str('STORE_ADDRESS'),
    email: str('STORE_EMAIL', 'support@example.com'),
    phone: str('STORE_PHONE'),
    currency: str('STORE_CURRENCY', str('DEFAULT_CURRENCY', 'USD')),
    country: str('STORE_COUNTRY', 'PK'),
    timezone: str('STORE_TIMEZONE', 'Asia/Karachi'),
  },
  smtp: { host: str('SMTP_HOST'), port: num('SMTP_PORT', 587), user: str('SMTP_USER'), password: str('SMTP_PASSWORD'), sender: str('EMAIL_SENDER', 'no-reply@example.com') },
  payment: { gateway: str('PAYMENT_GATEWAY'), publicKey: str('PAYMENT_PUBLIC_KEY'), secretKey: str('PAYMENT_SECRET_KEY'), webhookSecret: str('WEBHOOK_SECRET'), bankDetails: str('BANK_ACCOUNT_DETAILS') },
  cloudinary: { cloudName: str('CLOUDINARY_CLOUD_NAME'), apiKey: str('CLOUDINARY_API_KEY'), apiSecret: str('CLOUDINARY_API_SECRET') },
  /** Defaults for rules that admins can override in PlatformSetting. Blank / unset => sensible safe fallback. */
  rules: {
    commissionRate: num('SELLER_COMMISSION_RATE', 10), // percent
    minimumOrderValue: num('MINIMUM_ORDER_VALUE', 0),
    freeShippingThreshold: num('FREE_SHIPPING_THRESHOLD', 0), // 0 = disabled
    returnWindowDays: num('RETURN_POLICY_DAYS', 7),
    refundPolicyText: str('REFUND_POLICY'),
    returnPolicyText: str('RETURN_POLICY'),
    reservationMinutes: num('STOCK_RESERVATION_MINUTES', 30),
    minPayout: num('MINIMUM_PAYOUT', 50),
  },
  uploadsDir: str('UPLOADS_DIR', 'uploads'),
  isProd: str('NODE_ENV') === 'production',
  isTest: str('NODE_ENV') === 'test',
};

export function assertProductionConfig() {
  if (!env.isProd) return;
  const bad: string[] = [];
  if (env.jwtAccessSecret.startsWith('dev-only')) bad.push('JWT_ACCESS_SECRET');
  if (env.jwtRefreshSecret.startsWith('dev-only')) bad.push('JWT_REFRESH_SECRET');
  if (!env.cookieSecure) bad.push('COOKIE_SECURE=true');
  if (bad.length) throw new Error(`Refusing to start in production with default secrets: ${bad.join(', ')}`);
}
