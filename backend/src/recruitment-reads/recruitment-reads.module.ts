import { Module } from '@nestjs/common';
import { RecruitmentReadController } from './recruitment-read.controller';
import { RecruitmentReadRepository } from './recruitment-read.repository';

@Module({
  controllers: [RecruitmentReadController],
  providers: [RecruitmentReadRepository],
})
export class RecruitmentReadsModule {}
