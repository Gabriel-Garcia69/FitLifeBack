import { Injectable, OnModuleInit } from '@nestjs/common';
import * as webpush from 'web-push';

@Injectable()
export class WebPushService implements OnModuleInit {
  onModuleInit() {
    const vapidSubject = process.env.VAPID_SUBJECT;
    const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
    const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;

    if (!vapidSubject || !vapidPublicKey || !vapidPrivateKey) {
      throw new Error('VAPID keys are not configured. Check your .env file');
    }

    webpush.setVapidDetails(
      vapidSubject,
      vapidPublicKey,
      vapidPrivateKey,
    );
  }

  getWebPush() {
    return webpush;
  }

  getPublicKey(): string {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    
    if (!publicKey) {
      throw new Error('VAPID_PUBLIC_KEY is not configured');
    }
    
    return publicKey;
  }
}