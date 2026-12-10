"use client"

import Link from 'next/link';
import Modal from '@/components/ui/modals/Modal';
import modalStyles from '@/components/ui/modals/resource-modal.module.css';
import runHistoryStyles from './run-modal.module.css';
import Pill from '@/components/ui/Pill';
import type { RunStatus, RunTrigger } from '@/lib/types';
import type { Run } from '@/lib/data/runs';
import { capitalize } from "@/lib/utils/string";
import { formatDate, getDuration } from "@/lib/utils/date";
import { shortSha } from '@/lib/utils/git';
import EnvironmentLabel from './EnvironmentLabel';
import RepoLink from '@/components/ui/RepoLink';

const styles = { ...modalStyles, ...runHistoryStyles };

interface RunModalProps {
  mode: 'view' | 'edit' | 'create';
  id: string;
  status: RunStatus;
  pipelineName: Run['pipelineName'];
  runNumber: number;
  repoUrl: string | null;
  commitSha: string | null;
  environment: Run['environment'];
  trigger: RunTrigger;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  onClose: () => void;
}

export default function RunModal({
  mode = 'view',
  id,
  status,
  pipelineName,
  runNumber,
  repoUrl,
  commitSha,
  environment,
  trigger,
  startedAt,
  finishedAt,
  createdAt,
  onClose,
}: RunModalProps) {

  const duration = startedAt && finishedAt ? getDuration(startedAt, finishedAt) : startedAt ? 'Ongoing' : '—';

  const footer =
    <>
      <button className={`${styles.footerBtn} ${styles.cancelBtn}`} type="button" onClick={onClose}>Close</button>
      <Link target="_blank" href={`/runs/${id}`} className={`${styles.footerBtn} ${styles.createBtn}`}>View Full Run</Link>
    </>

  return (
    <Modal title="Run details" subtitle="Pipeline outcome, environment, and timing." classNames={styles} onClose={onClose} footer={footer} mode={mode}>
      <>
        <div className={styles.summaryRow}>
          <div className={styles.item}>
            <label>Pipeline</label>
            <div className={styles['pipeline-detail']}>
              <span className={styles['pipeline']}>{pipelineName} <span className={styles['run-number']}>#{runNumber}</span></span>
              {repoUrl && <span className={styles.repo}><RepoLink repoUrl={repoUrl} /></span>}
              {commitSha &&
                <>
                  <span className={styles.commitHash} title={commitSha}>
                    <ion-icon name="git-commit-outline"></ion-icon>
                    {shortSha(commitSha)}
                  </span>
                </>
              }
            </div>
          </div>
          {status && (
            <div className={styles.item}>
              <label>Status</label>
              <span><Pill variant={status} label={capitalize(status)} /></span>
            </div>
          )}
        </div>

        <div className={styles.detailsRow}>
          <div className={styles.item}>
            <label>Environment</label>
            <span className={styles.environmentValue}>{environment ? <EnvironmentLabel environment={environment} /> : 'None'}</span>
          </div>
          {trigger && (
            <div className={styles.item}>
              <label>Trigger</label>
              <span><Pill variant={trigger} label={trigger === 'api' ? 'API' : capitalize(trigger)} /></span>
            </div>
          )}
        </div>

        <div className={styles.metadataGrid}>
          <div className={styles.item}>
            <label>Created At</label>
            <span>{formatDate(createdAt)}</span>
          </div>
          <div className={styles.item}>
            <label>Duration</label>
            <span className={styles.detailValue}>
              <ion-icon name="stopwatch-outline"></ion-icon>
              {duration}
            </span>
          </div>
          <div className={styles.item}>
            <label>Start Time</label>
            <span>{startedAt ? formatDate(startedAt) : '—'}</span>
          </div>
        </div>
      </>
    </Modal>
  );
}
