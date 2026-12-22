import Link from 'next/link';
import styles from './webhook-reason.module.css';

export default function renderWebhookReason(reason: string, runId?: string | null) {
  if (!runId) return reason;

  // Keep the name recorded at delivery time, even if the pipeline has since been renamed.
  const match = reason.match(/^((?:Replayed: )?Started )(.+ #\d+)\.$/s);
  if (!match) return reason;

  const [, prefix, runLabel] = match;
  return (
    <>
      {prefix}
      <Link
        href={`/runs/${runId}`}
        className={styles['run-link']}
        target="_blank"
        rel="noopener noreferrer"
        onClick={e => e.stopPropagation()}
      >{runLabel}</Link>.
    </>
  );
}
