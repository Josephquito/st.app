import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  GraveyardAccountDTO,
  GraveyardDTO,
  StreamingAccountsService,
} from '../../services/streaming-accounts.service';
import {
  StreamingPlatformDTO,
  StreamingPlatformsService,
} from '../../services/streaming-platforms.service';
import {
  SuppliersService,
  SupplierOption,
} from '../../services/suppliers.service';
import { parseApiError } from '../../utils/error.utils';
import { formatDisplay } from '../../utils/date.utils';

/** Cementerio: todas las cuentas eliminadas, por plataforma, proveedor y fecha de baja. Solo lectura. */
@Component({
  selector: 'app-cementerio-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './cementerio.page.html',
})
export class CementerioPage implements OnInit {
  private api = inject(StreamingAccountsService);
  private platformsApi = inject(StreamingPlatformsService);
  private suppliersApi = inject(SuppliersService);

  readonly fmtDate = formatDisplay;

  data: GraveyardDTO | null = null;
  platforms: StreamingPlatformDTO[] = [];
  suppliers: SupplierOption[] = [];
  loading = false;
  errorMessage = '';

  q = '';
  platformId: number | null = null;
  supplierId: number | null = null;
  from = '';
  to = '';
  page = 1;
  expanded: number | null = null;

  private timer: any;
  private seq = 0;

  get pages() {
    return this.data
      ? Math.max(1, Math.ceil(this.data.total / this.data.limit))
      : 1;
  }

  /** Total sin filtrar por plataforma (suma de las pestañas) */
  get allCount() {
    return (this.data?.byPlatform ?? []).reduce((a, b) => a + b.count, 0);
  }

  async ngOnInit() {
    void this.platformsApi
      .findAll()
      .then((p) => (this.platforms = p))
      .catch(() => {});
    void this.suppliersApi
      .options()
      .then((s) => (this.suppliers = s))
      .catch(() => {});
    await this.load();
  }

  async load() {
    const seq = ++this.seq;
    this.loading = true;
    this.errorMessage = '';
    try {
      const d = await this.api.graveyard({
        search: this.q.trim(),
        platformId: this.platformId,
        supplierId: this.supplierId,
        deletedFrom: this.from,
        deletedTo: this.to,
        page: this.page,
      });
      if (seq === this.seq) this.data = d;
    } catch (e) {
      if (seq === this.seq) this.errorMessage = parseApiError(e);
    } finally {
      if (seq === this.seq) this.loading = false;
    }
  }

  changed() {
    this.page = 1;
    void this.load();
  }

  onSearch() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.changed(), 300);
  }

  pickPlatform(id: number | null) {
    this.platformId = id;
    this.changed();
  }

  clearFilters() {
    this.q = '';
    this.platformId = null;
    this.supplierId = null;
    this.from = '';
    this.to = '';
    this.changed();
  }

  get hasFilters() {
    return !!(
      this.q ||
      this.platformId ||
      this.supplierId ||
      this.from ||
      this.to
    );
  }

  go(p: number) {
    if (p < 1 || p > this.pages) return;
    this.page = p;
    void this.load();
  }

  toggle(a: GraveyardAccountDTO) {
    this.expanded = this.expanded === a.id ? null : a.id;
  }
}
