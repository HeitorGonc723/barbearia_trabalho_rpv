import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';
import { RotaPublica } from './auth/auth.decorator.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @RotaPublica()
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
