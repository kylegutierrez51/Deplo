import type { Metadata } from "next";
import styles from "@/components/ui/resource-list.module.css";
import layoutStyles from "@/app/environments/environments.module.css";
import Sidebar from "@/components/layout/sidebar/Sidebar";
import Subheader from "@/components/layout/subheader/Subheader";
import AddButton from "@/components/layout/subheader/AddButton";
import QueryFilterListbox from "@/components/ui/filters/QueryFilterListbox";
import SearchInput from "@/components/ui/filters/SearchInput";
import EnvironmentRow from '@/components/environments/EnvironmentRow';
import Pagination from '@/components/ui/pagination/Pagination';
import EmptyState from '@/components/ui/EmptyState';
import EnvModalController from '@/components/environments/EnvModalController';
import { getEnvironmentById, getEnvironmentsPage } from '@/lib/data/environments';
import { redirect } from 'next/navigation';
import { ENVIRONMENT_FILTERS } from '@/lib/filters/options';
import { hasActiveFilters, parseFilters, parseQuery } from '@/lib/filters/parse';
import { parsePage } from '@/lib/utils/pagination';

type SearchParams = Promise<{ mode?: string; id?: string; environment?: string; updated?: string; page?: string; q?: string | string[]; }>;

export const metadata: Metadata = { title: "Environments" };

export default async function Environments({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { mode, id, q } = params;
  const filters = parseFilters(params, ENVIRONMENT_FILTERS);
  const query = parseQuery(q);
  const filtered = hasActiveFilters(filters, ENVIRONMENT_FILTERS) || query !== "";

  const environments = await getEnvironmentsPage(filters, query, parsePage(params.page));

  const record = id ? await getEnvironmentById(id) : undefined;

  // edge case where an env gets deleted in one tab while the user is editing or viewing it in another tab
  if (id && !record && mode !== "create") redirect("/environments");

  const modal =
    mode === "create" ? { mode: "create" as const } :
      record && mode === "edit" ? { mode: "edit" as const, record } :
        record ? { mode: "view" as const, record } :
          null;

  return (
    <>
      <Sidebar activeItem="environments" />

      <main className={`page-content ${styles.page}`}>

        <Subheader
          title="Environments"
          subtitle="Manage deploy targets and their secret scoping.">
          <AddButton text={"New Environment"} url={"environments"} />
        </Subheader>

        {environments.total > 0 || filtered ? (
          <>
            <div className={styles.filters}>
              <div className={styles['filters-bar']}>
                <SearchInput placeholder={"Search by environment..."} styles={styles} />
                <QueryFilterListbox id={"environment"} name={"environment"} options={ENVIRONMENT_FILTERS.environment} value={filters.environment} />
                <QueryFilterListbox id={"updated"} name={"updated"} options={ENVIRONMENT_FILTERS.updated} value={filters.updated} />
              </div>
            </div>

            {environments.total > 0 ? (
              <>
                <div className={styles['list-panel']}>
                  <table className={`${styles.table} ${layoutStyles['environments-table']}`} aria-label="Environments">
                    <thead>
                      <tr>
                        {['Name', 'Environment type', 'Secrets', 'Last updated'].map(column => (
                          <th key={column} scope="col">{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {environments.rows.map((env) => (
                        <EnvironmentRow key={env.id} env={env} />
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className={styles.pagination}>
                  <Pagination page={environments.page} pageCount={environments.pageCount} total={environments.total} pageSize={environments.pageSize} />
                </div>
              </>
            ) : (
              <EmptyState
                icon="funnel-outline"
                heading="No matching environments"
                description="No environments match these filters."
                action={{ label: "Clear filters", href: "/environments" }}
              />
            )}
          </>
        ) : (
          <EmptyState
            icon="settings-outline"
            heading="No environments yet"
            description="An environment is a deploy target. Runs execute against one, and it scopes which secrets they can read."
            action={{ label: "New Environment", href: "/environments?mode=create", icon: "add-outline" }}
          />
        )}
      </main>

      {modal && (
        <EnvModalController
          mode={modal.mode}
          env={modal.record}
        />
      )}
    </>
  )
}
