import { Module } from '@nestjs/common';
import { EvidenceEvaluationModule } from '../evidence-evaluation/evidence-evaluation.module';
import { EvidenceIntelligenceController } from './evidence-intelligence.controller';
import { EvidenceIntelligenceRepository } from './evidence-intelligence.repository';
import { EvidenceIntelligenceService } from './evidence-intelligence.service';

@Module({
  imports: [EvidenceEvaluationModule],
  controllers: [EvidenceIntelligenceController],
  providers: [EvidenceIntelligenceRepository, EvidenceIntelligenceService],
})
export class EvidenceIntelligenceModule {}
