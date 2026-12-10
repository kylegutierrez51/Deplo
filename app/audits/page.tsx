import type { Metadata } from "next";
import styles from "@/components/ui/resource-list.module.css";
import layoutStyles from "./audit.module.css";
import Sidebar from "@/components/layout/sidebar/Sidebar";
import Subheader from "@/components/layout/subheader/Subheader";
import RefreshButton from "@/components/layout/subheader/RefreshButton";
import QueryFilterListbox from "@/components/ui/filters/QueryFilterListbox";
import SearchInput from "@/components/ui/filters/SearchInput";
import AuditRow from "@/components/audits/AuditRow";
import Pagination from "@/components/ui/pagination/Pagination";
import EmptyState from "@/components/ui/EmptyState";
import AuditModalController from "@/components/audits/AuditModalController";
import AutoRefresh from "@/components/ui/AutoRefresh";
import { getAuditsPage, getAuditById } from '@/lib/data/audits';
import { AUDIT_FILTERS } from '@/lib/filters/options';
import { hasActiveFilters, parseFilters, parseQuery } from '@/lib/filters/parse';
import { parsePage } from '@/lib/utils/pagination';

const REFRESH_INTERVAL_MS = 30_000;

type SearchParams = Promise<{ mode?: string; id?: string; resource?: string; range?: string; recency?: string; page?: string; q?: string | string[]; }>;

export const metadata: Metadata = { title: "Audits" };

export default async function AuditLog({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { mode, id, q } = params;
  const filters = parseFilters(params, AUDIT_FILTERS);
  const query = parseQuery(q);
  const filtered = hasActiveFilters(filters, AUDIT_FILTERS) || query !== "";

  const audits = await getAuditsPage(filters, query, parsePage(params.page));

  const record = id ? await getAuditById(id) : undefined;

  const modal =
    mode === "create" ? { mode: "create" as const } :
      record && mode === "edit" ? { mode: "edit" as const, record } :
        record ? { mode: "view" as const, record } :
          null;


  return (
    <>
      <Sidebar activeItem="audit" />

      <main className={`page-content ${styles.page}`}>

        <Subheader
          title="Audit Log"
          subtitle="Immutable record of every action taken across your workspace.">
          <RefreshButton />
        </Subheader>

        <AutoRefresh intervalMs={REFRESH_INTERVAL_MS} />

        {audits.total > 0 || filtered ? (
          <>
            <div className={styles.filters}>
              <div className={styles['filters-bar']}>
                <SearchInput
                  placeholder={"Search by action, resource, actor..."} styles={styles} />
                <QueryFilterListbox id={"resource"} name={"resource"} options={AUDIT_FILTERS.resource} value={filters.resource} />
                <QueryFilterListbox id={"range"} name={"range"} options={AUDIT_FILTERS.range} value={filters.range} />
                <QueryFilterListbox id={"recency"} name={"recency"} options={AUDIT_FILTERS.recency} value={filters.recency} />
              </div>
            </div>

            {audits.total > 0 ? (
              <>
                <div className={styles['list-panel']}>
                  <table className={`${styles.table} ${layoutStyles['audit-table']}`} aria-label="Audit log">
                    <thead>
                      <tr>
                        {["Action", "Resource", "Actor", "Time", "Open resource"].map(column => (
                          <th key={column} scope="col">{column === 'Open resource' ? <span className={styles['sr-only']}>{column}</span> : column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {audits.rows.map((audit) => (
                        <AuditRow key={audit.id} audit={audit} />
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className={styles.pagination}>
                  <Pagination page={audits.page} pageCount={audits.pageCount} total={audits.total} pageSize={audits.pageSize} />
                </div>
              </>
            ) : (
              <EmptyState
                icon="funnel-outline"
                heading="No matching entries"
                description="No audit entries match these filters."
                action={{ label: "Clear filters", href: "/audits" }}
              />
            )}
          </>
        ) : (
          <EmptyState
            icon="reader-outline"
            heading="Nothing recorded yet"
            description="Every create, edit, delete and approval decision is logged here."
          />
        )}
      </main>

      {modal && (
        <AuditModalController
          mode={modal.mode}
          audit={modal.record}
        />
      )}
    </>
  )
}