import { IsString, IsObject, IsOptional } from 'class-validator';

class KeysDto {
  @IsString()
  p256dh: string;

  @IsString()
  auth: string;
}

export class SubscribeDto {
  @IsString()
  endpoint: string;

  @IsObject()
  keys: KeysDto;

  @IsString()
  @IsOptional()
  deviceName?: string;
}