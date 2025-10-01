import { Controller, Post, Delete, Body, Param, UseGuards, Req, Get } from '@nestjs/common';
import { PushNotificationsService } from './push-notifications.service';
import { SubscribeDto } from './dto/susbcribe.dto';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';

@Controller('push-notifications')
export class PushNotificationsController {
  constructor(private readonly svc: PushNotificationsService) {}

  @Get('vapid-public-key')
  getPublicKey() {
    return { publicKey: this.svc.getPublicKey() };
  }

  @Post('subscribe')
  @UseGuards(JwtAuthGuard)
  subscribe(@Req() req, @Body() dto: SubscribeDto) {
    return this.svc.subscribe(req.user.id, dto);
  }

  @Delete('unsubscribe/:endpoint')
  @UseGuards(JwtAuthGuard)
  unsubscribe(@Req() req, @Param('endpoint') endpoint: string) {
    const decodedEndpoint = decodeURIComponent(endpoint);
    return this.svc.unsubscribe(req.user.id, decodedEndpoint);
  }

  @Get('subscriptions')
  @UseGuards(JwtAuthGuard)
  getSubscriptions(@Req() req) {
    return this.svc.getUserSubscriptions(req.user.id);
  }

  @Post('test')
  @UseGuards(JwtAuthGuard)
  test(@Req() req) {
    return this.svc.sendTestNotification(req.user.id);
  }
}