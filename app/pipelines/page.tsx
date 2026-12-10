import type { Metadata } from "next";
import styles from "@/components/ui/resource-list.module.css";
import layoutStyles from "@/app/pipelines/pipelines.module.css";
import Sidebar from "@/components/layout/sidebar/Sidebar";
import Subheader from "@/components/layout/subheader/Subheader";
import AddButton from "@/components/layout/subheader/AddButton";
import QueryFilterListbox from "@/components/ui/filters/QueryFilterListbox";
import SearchInput from "@/components/ui/filters/SearchInput";
import PipelineRow from "@/components/pipelines/PipelineRow";
import Pagination from "@/components/ui/pagination/Pagination";
import EmptyState from "@/components/ui/EmptyState";
import PipelineModalController from "@/components/pipelines/PipelineModalController";
import {
  countPipelines,
  getPipelineById,
  getPipelinesPage,
} from "@/lib/data/pipelines";
import { getEnvironments } from "@/lib/data/environments";
import { PIPELINE_FILTERS } from "@/lib/filters/options";
import { hasActiveFilters, parseFilters, parseQuery } from "@/lib/filters/parse";
import { parsePage } from "@/lib/utils/pagination";
import { redirect } from "next/navigation";

type SearchParams = Promise<{
  mode?: string;
  id?: string;
  status?: string;
  page?: string;
  q?: string | string[];
}>;

export const metadata: Metadata = { title: "Pipelines" };

export default async function Pipelines({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const { mode, id, q } = params;
  const filters = parseFilters(params, PIPELINE_FILTERS);
  const query = parseQuery(q);
  const filtered = hasActiveFilters(filters, PIPELINE_FILTERS) || query !== "";

  const [pipelines, totalPipelines] = await Promise.all([
    getPipelinesPage(filters, query, parsePage(params.page)),
    countPipelines(),
  ]);

  const record = id ? await getPipelineById(id) : undefined;

  // edge case where a pipeline gets deleted in one tab while the user is editing or viewing it in another tab
  if (id && !record && mode !== "create") redirect("/pipelines");

  const modal =
    mode === "create"
      ? { mode: "create" as const }
      : record && mode === "edit"
        ? { mode: "edit" as const, record }
        : record
          ? { mode: "view" as const, record }
          : null;

  // shows environment list in 'create' or 'edit' mode
  const environments =
    modal && modal.mode !== "view" ? await getEnvironments() : [];

  return (
    <>
      <Sidebar activeItem="pipelines" />

      <main className={`page-content ${styles.page}`}>
        <Subheader
          title="Pipelines"
          subtitle={
            <>
              <span id="subtitle-count">{totalPipelines}</span> pipelines across
              your repositories
            </>
          }
        >
          <AddButton text={"New Pipeline"} url={"pipelines"} />
        </Subheader>

        {pipelines.total > 0 || filtered ? (
          <>
            <div className={styles.filters}>
              <div className={styles["filters-bar"]}>
                <SearchInput
                  placeholder={"Search by pipeline, repo..."}
                  styles={styles}
                />
                <QueryFilterListbox
                  id={"status"}
                  name={"status"}
                  options={PIPELINE_FILTERS.status}
                  value={filters.status}
                />
                <QueryFilterListbox
                  id={"updated"}
                  name={"updated"}
                  options={PIPELINE_FILTERS.updated}
                  value={filters.updated}
                />
              </div>
            </div>

            {pipelines.total > 0 ? (
              <>
                <div className={styles["list-panel"]}>
                  <table
                    className={`${styles.table} ${layoutStyles["pipeline-table"]}`}
                    aria-label="Pipelines"
                  >
                    <thead>
                      <tr>
                        <th scope="col">Pipeline</th>
                        <th scope="col">Latest status</th>
                        <th scope="col">Latest run</th>
                        <th scope="col">
                          <span className={styles["sr-only"]}>Editor</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pipelines.rows.map((pipeline) => (
                        <PipelineRow key={pipeline.id} pipeline={pipeline} />
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className={styles.pagination}>
                  <Pagination
                    page={pipelines.page}
                    pageCount={pipelines.pageCount}
                    total={pipelines.total}
                    pageSize={pipelines.pageSize}
                  />
                </div>
              </>
            ) : (
              <EmptyState
                icon="funnel-outline"
                heading="No matching pipelines"
                description="No pipelines match these filters."
                action={{ label: "Clear filters", href: "/pipelines" }}
              />
            )}
          </>
        ) : (
          <EmptyState
            icon="git-network-outline"
            heading="No pipelines yet"
            description="Create a pipeline to draw the stages of your first deploy and wire them together."
            action={{
              label: "New Pipeline",
              href: "/pipelines?mode=create",
              icon: "add-outline",
            }}
          />
        )}
      </main>

      {modal && (
        <PipelineModalController
          mode={modal.mode}
          pipeline={modal.record}
          environments={environments}
        />
      )}
    </>
  );
}
