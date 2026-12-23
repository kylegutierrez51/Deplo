import styles from './log-line.module.css';
import type { LogSegment } from './ansi';

interface LogLineProps {
  lineNumber: number;
  segments: LogSegment[];
}

export default function LogLine({ lineNumber, segments }: LogLineProps) {
  return (
    <div className={styles['log-line']}>
      <span className={styles['log-num']}>{lineNumber}</span>
      <span className={styles['log-content']}>
        {segments.map(({ text, style }, index) => (
          <span key={index} style={style}>{text}</span>
        ))}
      </span>
    </div>
  )
}
