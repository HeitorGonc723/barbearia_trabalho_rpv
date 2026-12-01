import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    let url: URL;
    try {
      url = new URL(process.env.DATABASE_URL ?? '');
      if (url.protocol !== 'mysql:') throw new Error();
    } catch {
      throw new Error('Configure DATABASE_URL com uma URL MySQL válida');
    }
    url.searchParams.set('timezone', '+00:00');
    const adapter = new PrismaMariaDb(url.href);
    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
