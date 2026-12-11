import { Module } from '@nestjs/common';
import { SensitiveReadsController } from './sensitive-reads.controller';
import { PrivateDocumentSigner, SensitiveReadsRepository } from './sensitive-reads.repository';

@Module({
  controllers: [SensitiveReadsController],
  providers: [SensitiveReadsRepository, PrivateDocumentSigner],
})
export class SensitiveReadsModule {}
