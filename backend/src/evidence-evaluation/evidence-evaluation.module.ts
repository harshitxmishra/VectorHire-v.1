import { Module } from '@nestjs/common';
import { EvidenceEvaluationController } from './evidence-evaluation.controller';
import { EvidenceEvaluationRepository } from './evidence-evaluation.repository';

@Module({
  controllers: [EvidenceEvaluationController],
  providers: [EvidenceEvaluationRepository],
  exports: [EvidenceEvaluationRepository],
})
export class EvidenceEvaluationModule {}
