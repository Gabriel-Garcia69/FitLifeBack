import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { WebPushService } from '../config/webpush.config';
import { SupabaseService } from '../config/supabase.config';
import { SubscribeDto } from './dto/susbcribe.dto';
import * as webpush from 'web-push';

export interface PushSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh_key: string;
  auth_key: string;
  device_type: string;
  device_name: string;
  is_active: boolean;
}

@Injectable()
export class PushNotificationsService {
  private readonly logger = new Logger(PushNotificationsService.name);

  constructor(
    private readonly webpush: WebPushService,
    private readonly supa: SupabaseService,
  ) {}

  async subscribe(userId: string, dto: SubscribeDto) {
    const { data, error } = await this.supa.client
      .from('push_subscriptions')
      .upsert(
        {
          user_id: userId,
          endpoint: dto.endpoint,
          p256dh_key: dto.keys.p256dh,
          auth_key: dto.keys.auth,
          device_type: 'web',
          device_name: dto.deviceName || 'Web Browser',
          is_active: true,
          last_used_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' }
      )
      .select()
      .single();

    if (error) throw new BadRequestException(error.message);
    return data;
  }

  async unsubscribe(userId: string, endpoint: string) {
    const { error } = await this.supa.client
      .from('push_subscriptions')
      .update({ is_active: false })
      .eq('user_id', userId)
      .eq('endpoint', endpoint);

    if (error) throw new BadRequestException(error.message);
    return { ok: true };
  }

  async getUserSubscriptions(userId: string): Promise<PushSubscription[]> {
    const { data, error } = await this.supa.adminClient
      .from('push_subscriptions')
      .select('*')
      .eq('user_id', userId)
      .eq('is_active', true);

    if (error) throw new BadRequestException(error.message);
    return data as PushSubscription[];
  }

  async sendPushNotification(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, any>
  ) {
    try {
      const subscriptions = await this.getUserSubscriptions(userId);

      if (!subscriptions || subscriptions.length === 0) {
        this.logger.warn(`No active subscriptions found for user ${userId}`);
        return { sent: 0, failed: 0 };
      }

      const payload = JSON.stringify({
        title,
        body,
        icon: '/icon.png',
        badge: '/badge.png',
        data: data || {},
        timestamp: Date.now(),
      });

      const results = await Promise.allSettled(
        subscriptions.map(sub =>
          this.webpush.getWebPush().sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh_key,
                auth: sub.auth_key,
              },
            },
            payload
          )
        )
      );

      let sent = 0;
      let failed = 0;
      const failedEndpoints: string[] = [];

      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          sent++;
        } else {
          failed++;
          const error = result.reason;
          
          if (
            error.statusCode === 404 ||
            error.statusCode === 410 ||
            error.statusCode === 401
          ) {
            failedEndpoints.push(subscriptions[index].endpoint);
          }
          
          this.logger.error(
            `Failed to send push to subscription ${index}: ${error.message}`
          );
        }
      });

      if (failedEndpoints.length > 0) {
        await this.deactivateSubscriptions(failedEndpoints);
      }

      this.logger.log(
        `Push sent to user ${userId}: ${sent} success, ${failed} failed`
      );

      return { sent, failed };
    } catch (error) {
      this.logger.error(`Error sending push notification: ${error.message}`);
      throw new BadRequestException('Failed to send push notification');
    }
  }

  private async deactivateSubscriptions(endpoints: string[]) {
    const { error } = await this.supa.adminClient
      .from('push_subscriptions')
      .update({ is_active: false })
      .in('endpoint', endpoints);

    if (error) {
      this.logger.error(`Failed to deactivate subscriptions: ${error.message}`);
    } else {
      this.logger.log(`Deactivated ${endpoints.length} invalid subscriptions`);
    }
  }

  async sendTestNotification(userId: string) {
    return this.sendPushNotification(
      userId,
      'Notificación de Prueba',
      'Esta es una notificación de prueba desde FitLife',
      { type: 'test', action: 'view' }
    );
  }

  getPublicKey(): string {
    return this.webpush.getPublicKey();
  }
}