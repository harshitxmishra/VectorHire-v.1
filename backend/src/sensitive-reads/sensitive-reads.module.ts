import { Module } from '@nestjs/common';
import { SensitiveReadsController } from './sensitive-reads.controller';
import { PrivateDocumentSigner, SensitiveReadsRepository } from './sensitive-reads.repository';
import { StorageModule } from '../storage/storage.module';

@Module({
  controllers: [SensitiveReadsController],
  imports: [StorageModule],
  providers: [SensitiveReadsRepository, PrivateDocumentSigner],
})
export class SensitiveReadsModule {}
