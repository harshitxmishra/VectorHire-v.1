import { Module } from '@nestjs/common';
import { RecruitmentWriteController } from './recruitment-write.controller';
import { RecruitmentWriteRepository } from './recruitment-write.repository';

@Module({
  controllers: [RecruitmentWriteController],
  providers: [RecruitmentWriteRepository],
})
export class RecruitmentWritesModule {}
