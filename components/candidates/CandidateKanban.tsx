'use client';

import React from 'react';
import {
  makeStyles,
  tokens,
  shorthands,
  Badge,
  Button,
  Avatar,
  Body2,
  Caption1,
  Menu,
  MenuTrigger,
  MenuList,
  MenuItem,
  MenuPopover,
} from '@fluentui/react-components';
import {
  Sparkle16Regular,
  MoreHorizontal20Regular,
  Code16Regular,
  ArrowSyncRegular,
} from '@fluentui/react-icons';
import { Candidate, JobMatchResult } from '@/lib/types';
import {
  HIRING_STAGES,
  HiringStage,
  ALLOWED_TRANSITIONS,
  STAGE_DISPLAY_NAMES,
  normalizeHiringStage,
} from '@/lib/workflow/hiring-state-machine';

const useStyles = makeStyles({
  board: {
    display: 'flex',
    gap: tokens.spacingHorizontalM,
    overflowX: 'auto',
    paddingBottom: tokens.spacingVerticalL,
    minHeight: '520px',
  },
  column: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: '280px',
    maxWidth: '280px',
    backgroundColor: tokens.colorNeutralBackground2,
    borderRadius: tokens.borderRadiusLarge,
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke2),
    padding: tokens.spacingVerticalM,
    gap: tokens.spacingVerticalM,
  },
  columnHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
  },
  columnTitle: {
    fontWeight: 700,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  columnCount: {
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    paddingTop: '2px',
    paddingBottom: '2px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground3,
    fontSize: tokens.fontSizeBase100,
    fontWeight: 700,
    color: tokens.colorNeutralForeground1,
  },
  cardList: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    flex: 1,
    overflowY: 'auto',
    maxHeight: '620px',
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingVerticalM,
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke2),
    transition: `all ${tokens.durationFast} ${tokens.curveEasyEase}`,
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      ...shorthands.borderColor(tokens.colorNeutralStroke1Hover),
      transform: 'translateY(-2px)',
    },
  },
  cardHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
  },
  candidateName: {
    fontWeight: 600,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  cardMeta: {
    fontSize: tokens.fontSizeBase100,
    color: tokens.colorNeutralForeground3,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  cardFooter: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: tokens.spacingVerticalXS,
    paddingTop: tokens.spacingVerticalXS,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  scoreBadge: {
    fontWeight: 700,
  },
  emptyColumn: {
    padding: tokens.spacingVerticalXL,
    textAlign: 'center',
    color: tokens.colorNeutralForeground4,
    fontSize: tokens.fontSizeBase200,
    ...shorthands.border('1px', 'dashed', tokens.colorNeutralStroke2),
    borderRadius: tokens.borderRadiusMedium,
  },
});

interface CandidateKanbanProps {
  candidates: Candidate[];
  matches?: Record<number, JobMatchResult>;
  onStatusChange: (candidate: Candidate, newStatus: string) => void;
  onViewAnalysis: (candidate: Candidate) => void;
}

const STAGES: { id: HiringStage; label: string }[] = [
  { id: 'APPLIED', label: 'Applied' },
  { id: 'SCREENING', label: 'Screening' },
  { id: 'TECHNICAL_EVAL', label: 'Technical Eval' },
  { id: 'INTERVIEW_SCHEDULED', label: 'Interview Scheduled' },
  { id: 'INTERVIEW_COMPLETED', label: 'Interview Completed' },
  { id: 'OFFER_SENT', label: 'Offer Sent' },
  { id: 'HIRED', label: 'Hired' },
  { id: 'REJECTED', label: 'Rejected' },
];

export function CandidateKanban({
  candidates,
  matches = {},
  onStatusChange,
  onViewAnalysis,
}: CandidateKanbanProps) {
  const styles = useStyles();

  const getStageColor = (score: number) => {
    if (score >= 85) return tokens.colorPaletteGreenForeground1;
    if (score >= 70) return tokens.colorPaletteYellowForeground1;
    return tokens.colorNeutralForeground3;
  };

  return (
    <div className={styles.board}>
      {STAGES.map((stage) => {
        const stageCandidates = candidates.filter(
          (c) => normalizeHiringStage(c.status) === stage.id
        );

        return (
          <div key={stage.id} className={styles.column}>
            <div className={styles.columnHeader}>
              <span className={styles.columnTitle}>{stage.label}</span>
              <span className={styles.columnCount}>{stageCandidates.length}</span>
            </div>

            <div className={styles.cardList}>
              {stageCandidates.length === 0 ? (
                <div className={styles.emptyColumn}>No candidates</div>
              ) : (
                stageCandidates.map((candidate) => {
                  const match = matches[candidate.id];
                  const currentNorm = normalizeHiringStage(candidate.status);
                  const allowedNext = ALLOWED_TRANSITIONS[currentNorm] || [];

                  return (
                    <div key={candidate.id} className={styles.card}>
                      <div className={styles.cardHeader}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, overflow: 'hidden' }}>
                          <Avatar name={candidate.full_name} size={28} color="brand" />
                          <div style={{ overflow: 'hidden' }}>
                            <div className={styles.candidateName}>{candidate.full_name}</div>
                            <div className={styles.cardMeta}>{candidate.college}</div>
                          </div>
                        </div>

                        <Menu>
                          <MenuTrigger disableButtonEnhancement>
                            <Button
                              appearance="transparent"
                              size="small"
                              icon={<MoreHorizontal20Regular />}
                            />
                          </MenuTrigger>
                          <MenuPopover>
                            <MenuList>
                              <MenuItem
                                icon={<Sparkle16Regular />}
                                onClick={() => onViewAnalysis(candidate)}
                              >
                                View AI Analysis
                              </MenuItem>
                              {allowedNext.map((nextStage) => (
                                <MenuItem
                                  key={nextStage}
                                  icon={<ArrowSyncRegular />}
                                  onClick={() => onStatusChange(candidate, STAGE_DISPLAY_NAMES[nextStage])}
                                >
                                  Advance to {STAGE_DISPLAY_NAMES[nextStage]}
                                </MenuItem>
                              ))}
                            </MenuList>
                          </MenuPopover>
                        </Menu>
                      </div>

                      <div style={{ display: 'flex', gap: tokens.spacingHorizontalXS, flexWrap: 'wrap' }}>
                        <Badge
                          appearance="tint"
                          style={{
                            color: candidate.ai_score == null ? tokens.colorNeutralForeground3 : getStageColor(candidate.ai_score),
                            fontWeight: 700,
                          }}
                        >
                          AI: {candidate.ai_score == null ? "Unavailable" : `${candidate.ai_score}%`}
                        </Badge>

                        {match ? (
                          <Badge appearance="tint" color="informative">
                            JD: {match.match_percentage}%
                          </Badge>
                        ) : null}

                        {candidate.cgpa ? (
                          <Badge appearance="tint">
                            CGPA {candidate.cgpa}
                          </Badge>
                        ) : null}

                        {candidate.github ? (
                          <Badge appearance="tint" color="brand" icon={<Code16Regular />}>
                            GitHub
                          </Badge>
                        ) : null}
                      </div>

                      <div className={styles.cardFooter}>
                        <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
                          {candidate.email}
                        </Caption1>
                        <Button
                          appearance="subtle"
                          size="small"
                          icon={<Sparkle16Regular />}
                          onClick={() => onViewAnalysis(candidate)}
                        >
                          Insights
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
