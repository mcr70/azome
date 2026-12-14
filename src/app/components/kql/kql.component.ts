import {
  AfterViewInit, Component, ElementRef, EventEmitter,
  HostListener, Input, OnChanges, OnDestroy, OnInit,
  Output, ViewChild
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import {
  LucideChevronDown, LucideDynamicIcon, LucidePlay,
  LucideRefreshCw, LucideSave, LucideSquare, LucideX
} from '@lucide/angular';
import { QueryEditorComponent } from '@components/query-editor/query-editor.component';
import type { QueryEditorExtensions } from '@components/query-editor/query-editor.component';
import { kqlEditorExtensions } from '@components/query-editor/extensions/kql';
import type { KqlCompletionSchema } from '@components/query-editor/extensions/kql';
import { Subscription, catchError, finalize, forkJoin, of } from 'rxjs';
import {
  LogAnalyticsSchemaTable, LogAnalyticsService, LogAnalyticsTable
} from '@services/azure/log-analytics.service';
import {
  ResourceKqlQueryOption,
  buildDefaultResourceKqlQuery,
  buildResourceKqlQueries
} from './kql-resource-query';
import {
  ResourceSelectionService,
  SelectedAzureResource
} from '@services/azome/resource-selection.service';
import { KqlTableDefaultsService } from '@services/azome/kql-table-defaults.service';
import { TimeRangeSelectComponent } from '@components/time-range-select/time-range-select.component';

const SAVED_KQL_QUERIES_KEY = 'azome.savedKqlQueries';
const RESULTS_PAGE_SIZE = 50;

interface SavedKqlQuery {
  name: string;
  query: string;
}

@Component({
  selector: 'app-kql',
  standalone: true,
  imports: [FormsModule, LucideDynamicIcon, QueryEditorComponent, TimeRangeSelectComponent],
  templateUrl: './kql.component.html',
  styleUrl: './kql.component.scss'
})
export class KqlComponent implements OnChanges, OnInit, AfterViewInit, OnDestroy {
  @Input({ required: true }) workspaceId = '';
  @Input() workspaceName = '';
  @Input() targetResource: SelectedAzureResource | null = null;
  @Input() targetCategory: string | null = null;
  @Output() close = new EventEmitter<void>();
  @ViewChild('dialog') private dialog!: ElementRef<HTMLDialogElement>;
  @ViewChild(QueryEditorComponent) private queryEditor?: QueryEditorComponent;
  @ViewChild('savedQueriesMenu') private savedQueriesMenu?: ElementRef<HTMLDetailsElement>;
  @ViewChild('sourceTablesPanel') private sourceTablesPanel?: ElementRef<HTMLDetailsElement>;

  public readonly playIcon = LucidePlay.icon;
  public readonly stopIcon = LucideSquare.icon;
  public readonly closeIcon = LucideX.icon;
  public readonly saveIcon = LucideSave.icon;
  public readonly chevronIcon = LucideChevronDown.icon;
  public readonly rescanIcon = LucideRefreshCw.icon;
  public editorExtensions: QueryEditorExtensions = this.createEditorExtensions([]);
  public savedQueries: SavedKqlQuery[] = [];
  public selectedSavedQueryName = '';
  public selectedResourceQueryLabel = '';
  public queryName = '';
  public savedQueryError: string | null = null;
  public query = '';
  public timespan = '24h';
  public tableFilter = '';
  public tables: LogAnalyticsSchemaTable[] = [];
  public selectedTable: LogAnalyticsSchemaTable | null = null;
  public sourceTables: LogAnalyticsSchemaTable[] = [];
  public sourceScanDurationMs: number | null = null;
  public tableScope: 'recent' | 'all' = 'recent';
  public activeTableNames: Set<string> | null = null;
  public activityError: string | null = null;
  public results: LogAnalyticsTable[] | null = null;
  public tablesLoading = false;
  public loading = false;
  public tablesError: string | null = null;
  public queryError: string | null = null;

  private lastAppliedResourceQuery = '';
  private resourceQueriesCache: ResourceKqlQueryOption[] | null = null;
  private resourceQueriesCacheKey: {
    targetResource: SelectedAzureResource | null;
    globalResources: readonly SelectedAzureResource[];
    tables: LogAnalyticsSchemaTable[];
    category: string | null;
  } | null = null;
  private tablesSubscription?: Subscription;
  private querySubscription?: Subscription;
  private readonly resultPages = new Map<number, number>();

  constructor(
    private readonly logAnalytics: LogAnalyticsService,
    private readonly resourceSelection: ResourceSelectionService,
    private readonly kqlTableDefaults: KqlTableDefaultsService
  ) {
    this.loadSavedQueries();
  }

  ngOnInit(): void {
    this.kqlTableDefaults.preload().subscribe();
  }

  ngAfterViewInit(): void {
    this.dialog.nativeElement.showModal();
    this.queryEditor?.focus();
  }

  ngOnChanges(): void {
    this.cancelQuery();
    this.tablesSubscription?.unsubscribe();
    this.tables = [];
    this.selectedTable = null;
    this.resetSourceTables();
    this.tableScope = 'recent';
    this.activeTableNames = null;
    this.activityError = null;
    this.results = null;
    this.query = '';
    this.lastAppliedResourceQuery = '';
    this.selectedResourceQueryLabel = '';
    this.queryName = '';
    this.selectedSavedQueryName = '';
    this.tableFilter = '';
    this.queryError = null;
    this.tablesError = null;
    if (this.workspaceId) {
      this.loadTables();
    }
    this.initializeDefaultQuery();
  }

  ngOnDestroy(): void {
    this.tablesSubscription?.unsubscribe();
    this.querySubscription?.unsubscribe();
    this.dialog?.nativeElement.close();
  }

  public get filteredTables(): LogAnalyticsSchemaTable[] {
    const filter = this.tableFilter.trim().toLowerCase();
    return this.tables.filter((table) =>
      table.name.toLowerCase().includes(filter)
      && (this.tableScope === 'all' || this.activeTableNames?.has(table.name))
    );
  }

  public loadTables(): void {
    this.tablesSubscription?.unsubscribe();
    this.resetSourceTables();
    this.tablesLoading = true;
    this.tablesError = null;
    this.activityError = null;
    this.tablesSubscription = forkJoin({
      tables: this.logAnalytics.getTables(this.workspaceId),
      activeNames: this.logAnalytics.getActiveTableNames(this.workspaceId).pipe(
        catchError((error: unknown) => {
          this.activityError = this.errorMessage(error);
          this.tableScope = 'all';
          return of(null);
        })
      )
    }).pipe(
      finalize(() => this.tablesLoading = false)
    ).subscribe({
      next: ({ tables, activeNames }) => {
        this.tables = tables;
        this.editorExtensions = this.createEditorExtensions(tables);
        this.activeTableNames = activeNames === null ? null : new Set(activeNames);
        if (this.sourceTablesPanel?.nativeElement.open) {
          this.scanSourceTables();
        }
        if (!this.query.trim() || this.query === this.lastAppliedResourceQuery) {
          this.initializeDefaultQuery();
        }
      },
      error: (error: unknown) => this.tablesError = this.errorMessage(error)
    });
  }

  /**
   * The list of currently targeted Azure resources.
   */
  public get selectedResources(): readonly SelectedAzureResource[] {
    if (this.targetResource) {
      return [this.targetResource];
    }
    return this.resourceSelection.selectedResources;
  }

  /**
   * Tailored KQL query options based on the currently selected resources and workspace tables.
   * The result is memoized by input references because this getter runs on every change
   * detection cycle.
   */
  public get selectedResourceQueries(): ResourceKqlQueryOption[] {
    const globalResources = this.resourceSelection.selectedResources;
    const key = this.resourceQueriesCacheKey;

    if (
      this.resourceQueriesCache
      && key
      && key.targetResource === this.targetResource
      && key.globalResources === globalResources
      && key.tables === this.tables
      && key.category === this.targetCategory
    ) {
      return this.resourceQueriesCache;
    }

    this.resourceQueriesCache = buildResourceKqlQueries(
      this.selectedResources,
      this.tables,
      this.targetCategory ?? undefined
    );
    this.resourceQueriesCacheKey = {
      targetResource: this.targetResource,
      globalResources,
      tables: this.tables,
      category: this.targetCategory
    };
    return this.resourceQueriesCache;
  }

  /**
   * Populates the query editor with a tailored resource query.
   *
   * @param option The selected query option to apply.
   */
  public applyResourceQuery(option: ResourceKqlQueryOption): void {
    this.query = option.query;
    this.lastAppliedResourceQuery = option.query;
    this.selectedResourceQueryLabel = option.label;
    this.selectedSavedQueryName = '';
    this.queryName = '';
    this.selectedTable = null;
  }

  /**
   * Handles user-driven changes to the query editor text.
   *
   * @param newQuery Updated KQL query string.
   */
  public onQueryChange(newQuery: string): void {
    this.query = newQuery;
    if (newQuery !== this.lastAppliedResourceQuery) {
      this.selectedResourceQueryLabel = '';
    }
  }

  /**
   * Initializes the query editor with a default query from selected resources if available.
   */
  private initializeDefaultQuery(): void {
    if (!this.query.trim() || this.query === this.lastAppliedResourceQuery) {
      const options = this.selectedResourceQueries;
      if (options.length > 0) {
        this.query = options[0].query;
        this.lastAppliedResourceQuery = options[0].query;
        this.selectedResourceQueryLabel = options[0].label;
      }
    }
  }

  public selectTable(table: LogAnalyticsSchemaTable): void {
    this.resetSourceTables();
    this.selectedTable = table;
    this.selectedSavedQueryName = '';
    this.selectedResourceQueryLabel = '';
    this.lastAppliedResourceQuery = '';
    this.queryName = '';
    this.kqlTableDefaults.getDefaultQueryForTable(table).subscribe((query) => {
      this.query = query;
    });
  }

  public onSourceTablesToggle(open: boolean): void {
    if (open && this.sourceScanDurationMs === null && !this.tablesLoading && !this.tablesError) {
      this.scanSourceTables();
    }
  }

  /**
   * Creates editor extensions for highlighting and completion based on the workspace schema.
   * @param tables Tables of the workspace with their columns
   */
  private createEditorExtensions(tables: LogAnalyticsSchemaTable[]): QueryEditorExtensions {
    const schema: KqlCompletionSchema = {
      tables: tables.map((table) => ({
        name: table.name,
        columns: table.columns.map((column) => column.name)
      }))
    };
    return kqlEditorExtensions(() => schema);
  }

  public scanSourceTables(): void {
    const started = performance.now();
    const names = new Set(this.query.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []);
    this.sourceTables = this.tables.filter((table) => names.has(table.name));
    this.sourceScanDurationMs = performance.now() - started;
  }

  public saveQuery(): void {
    const name = this.queryName.trim();
    const query = this.query.trim();
    if (!name || !query) {
      return;
    }
    const index = this.savedQueries.findIndex((item) => item.name.toLowerCase() === name.toLowerCase());
    const queries = [...this.savedQueries];
    if (index >= 0) {
      queries[index] = { name, query };
    } else {
      queries.push({ name, query });
    }
    if (this.persistSavedQueries(queries)) {
      this.savedQueries = queries;
      this.selectedSavedQueryName = name;
      this.queryName = name;
    }
  }

  public selectSavedQuery(savedQuery: SavedKqlQuery): void {
    if (this.loading) {
      return;
    }
    this.resetSourceTables();
    this.query = savedQuery.query;
    this.lastAppliedResourceQuery = '';
    this.selectedResourceQueryLabel = '';
    this.queryName = savedQuery.name;
    this.selectedSavedQueryName = savedQuery.name;
    this.selectedTable = null;
    this.results = null;
    this.queryError = null;
    if (this.savedQueriesMenu) {
      this.savedQueriesMenu.nativeElement.open = false;
      this.savedQueriesMenu.nativeElement.querySelector('summary')?.focus();
    }
  }

  public deleteSavedQuery(name: string): void {
    const queries = this.savedQueries.filter((item) => item.name !== name);
    if (this.persistSavedQueries(queries)) {
      this.savedQueries = queries;
      if (this.selectedSavedQueryName === name) {
        this.selectedSavedQueryName = '';
        this.queryName = '';
      }
    }
  }

  @HostListener('document:click', ['$event'])
  public closeSavedQueriesOnOutsideClick(event: MouseEvent): void {
    const menu = this.savedQueriesMenu?.nativeElement;
    if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) {
      menu.open = false;
    }
  }

  /**
   * Converts the UI time-range value (MetricTimeRange) to the Log Analytics
   * ISO-8601 duration string expected by the backend query API.
   *
   * @param value UI time-range value, e.g. `24h`.
   * @returns ISO-8601 duration string, e.g. `P1D`.
   */
  private toLogAnalyticsTimespan(value: string): string {
    switch (value) {
      case '1h':
        return 'PT1H';
      case '6h':
        return 'PT6H';
      case '24h':
        return 'P1D';
      case '7d':
        return 'P7D';
      case '30d':
        return 'P30D';
      default:
        // Fallback to the original value – safest default.
        return value;
    }
  }

  public runQuery(): void {
    const query = this.query.trim();
    if (!query || !this.workspaceId || this.loading) {
      return;
    }
    this.results = null;
    this.resultPages.clear();
    this.queryError = null;
    this.loading = true;
    const timespanParam = this.toLogAnalyticsTimespan(this.timespan);
    this.querySubscription = this.logAnalytics
      .query(this.workspaceId, query, timespanParam)
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: (response) => {
          this.results = response.tables;
          this.queryError = response.error
            ? `Partial results: ${this.errorMessage(response.error)}`
            : null;
        },
        error: (error: unknown) => (this.queryError = this.errorMessage(error)),
      });
  }

  public cancelQuery(): void {
    this.querySubscription?.unsubscribe();
    this.loading = false;
  }

  public runOrStopQuery(): void {
    if (this.loading) {
      this.cancelQuery();
      return;
    }
    this.runQuery();
  }

  public getPageCount(table: LogAnalyticsTable): number {
    return Math.max(1, Math.ceil(table.rows.length / RESULTS_PAGE_SIZE));
  }

  public getCurrentPage(tableIndex: number): number {
    return this.resultPages.get(tableIndex) ?? 0;
  }

  public getPageRows(table: LogAnalyticsTable, tableIndex: number): unknown[][] {
    const start = this.getCurrentPage(tableIndex) * RESULTS_PAGE_SIZE;
    return table.rows.slice(start, start + RESULTS_PAGE_SIZE);
  }

  public goToPage(table: LogAnalyticsTable, tableIndex: number, page: number): void {
    const lastPage = this.getPageCount(table) - 1;
    this.resultPages.set(tableIndex, Math.min(Math.max(page, 0), lastPage));
  }

  public formatCell(value: unknown): string {
    if (value === null || value === undefined) {
      return '';
    }
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }

  private resetSourceTables(): void {
    this.sourceTables = [];
    this.sourceScanDurationMs = null;
    if (this.sourceTablesPanel) {
      this.sourceTablesPanel.nativeElement.open = false;
    }
  }

  private loadSavedQueries(): void {
    try {
      const storedValue = localStorage.getItem(SAVED_KQL_QUERIES_KEY);
      if (!storedValue) {
        return;
      }
      const parsed: unknown = JSON.parse(storedValue);
      if (!Array.isArray(parsed) || !parsed.every((item): item is SavedKqlQuery =>
        item !== null && typeof item === 'object'
        && typeof item.name === 'string' && item.name.trim().length > 0
        && typeof item.query === 'string' && item.query.trim().length > 0
      )) {
        throw new Error('Saved KQL queries have an invalid format.');
      }
      this.savedQueries = parsed;
    } catch {
      this.savedQueryError = 'Saved queries could not be loaded from local storage.';
    }
  }

  private persistSavedQueries(queries: SavedKqlQuery[]): boolean {
    try {
      localStorage.setItem(SAVED_KQL_QUERIES_KEY, JSON.stringify(queries));
      this.savedQueryError = null;
      return true;
    } catch {
      this.savedQueryError = 'Saved queries could not be written to local storage.';
      return false;
    }
  }

  private errorMessage(error: unknown): string {
    let body: unknown = error instanceof HttpErrorResponse ? error.error : error;
    if (typeof body === 'string') {
      const text = body.trim();
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }

    const messages: string[] = [];
    const seenMessages = new Set<string>();
    const visited = new Set<object>();
    const identifiers = new Map<string, string>();
    const visit = (value: unknown): void => {
      if (typeof value === 'string') {
        const message = value.trim();
        if (message && !seenMessages.has(message)) {
          seenMessages.add(message);
          messages.push(message);
        }
        return;
      }
      if (!value || typeof value !== 'object' || visited.has(value)) {
        return;
      }
      visited.add(value);
      if (Array.isArray(value)) {
        value.forEach(visit);
        return;
      }
      const details = value as Record<string, unknown>;
      for (const key of ['innererror', 'innerError', 'details', 'errors', 'error']) {
        visit(details[key]);
      }
      const message = typeof details['message'] === 'string' ? details['message'].trim() : '';
      const code = typeof details['code'] === 'string' ? details['code'].trim() : '';
      const identity = message || code;
      if (identity && !seenMessages.has(identity)) {
        seenMessages.add(identity);
        messages.push(code && message ? `${code}: ${message}` : identity);
      }
      for (const [key, label] of [['correlationId', 'Correlation ID'], ['requestId', 'Request ID']]) {
        if (typeof details[key] === 'string' && details[key]) {
          identifiers.set(label, details[key]);
        }
      }
    };
    visit(body);

    if (messages.length === 0) {
      messages.push(error instanceof Error ? error.message : 'Log Analytics request failed.');
    }
    if (error instanceof HttpErrorResponse) {
      messages.push(error.status === 0 ? 'Network request failed.' : `HTTP ${error.status}`);
      const requestId = error.headers.get('x-ms-request-id');
      const correlationId = error.headers.get('x-ms-correlation-request-id');
      if (requestId) {
        identifiers.set('Request ID', requestId);
      }
      if (correlationId) {
        identifiers.set('Correlation ID', correlationId);
      }
    }
    for (const [label, value] of identifiers) {
      messages.push(`${label}: ${value}`);
    }
    return messages.join('\n');
  }
}
