import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  PausedAccountStatus,
  PausedSaleDTO,
  PausedSalesDTO,
  StreamingSalesService,
} from '../../services/streaming-sales.service';
import {
  StreamingPlatformDTO,
  StreamingPlatformsService,
} from '../../services/streaming-platforms.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../components/toast/toast.service';
import { ConfirmActionModal } from '../../modales/confirmacion/confirm-action/confirm-action.modal';
import { parseApiError } from '../../utils/error.utils';
import { formatDisplay } from '../../utils/date.utils';

type Chip = { value: PausedAccountStatus | null; label: string };

/**
 * Ventas en pausa: cada venta pausada con su cuenta (aunque esté eliminada), el cliente y los días que se le deben.
 * Única acción: "Vaciar perfil" (cierra la venta). Se revisa una por una: si el cliente ya tiene otra venta activa
 * en la misma plataforma casi siempre fue un reemplazo en el que la pausa vieja no se cerró.
 */
@Component({
  selector: 'app-ventas-en-pausa-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ConfirmActionModal],
  templateUrl: './ventas-en-pausa.page.html',
})
export class VentasEnPausaPage implements OnInit {
  private api = inject(StreamingSalesService);
  private platformsApi = inject(StreamingPlatformsService);
  private toast = inject(ToastService);
  private auth = inject(AuthService);

  readonly fmtDate = formatDisplay;
  readonly chips: Chip[] = [
    { value: null, label: 'Todas' },
    { value: 'DELETED', label: 'Cuenta eliminada' },
    { value: 'EXPIRED', label: 'Cuenta vencida' },
    { value: 'INACTIVE', label: 'Cuenta inactiva' },
    { value: 'ACTIVE', label: 'Cuenta activa' },
  ];

  data: PausedSalesDTO | null = null;
  platforms: StreamingPlatformDTO[] = [];
  loading = false;
  errorMessage = '';

  accountStatus: PausedAccountStatus | null = null;
  platformId: number | null = null;
  replaced = false;
  q = '';
  page = 1;

  toClose: PausedSaleDTO | null = null;
  closing = false;

  private timer: any;
  private seq = 0;

  get canClose() {
    return this.auth.hasPermission('STREAMING_SALES:UPDATE');
  }

  get pages() {
    return this.data
      ? Math.max(1, Math.ceil(this.data.total / this.data.limit))
      : 1;
  }

  async ngOnInit() {
    void this.platformsApi
      .findAll()
      .then((p) => (this.platforms = p))
      .catch(() => {});
    await this.load();
  }

  async load(silent = false) {
    const seq = ++this.seq;
    if (!silent) this.loading = true;
    this.errorMessage = '';
    try {
      const d = await this.api.paused({
        search: this.q.trim(),
        accountStatus: this.accountStatus,
        platformId: this.platformId,
        replaced: this.replaced,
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

  pick(v: PausedAccountStatus | null) {
    this.accountStatus = v;
    this.changed();
  }

  toggleReplaced() {
    this.replaced = !this.replaced;
    this.changed();
  }

  clearFilters() {
    this.q = '';
    this.platformId = null;
    this.accountStatus = null;
    this.replaced = false;
    this.changed();
  }

  get hasFilters() {
    return !!(this.q || this.platformId || this.accountStatus || this.replaced);
  }

  count(c: Chip): number | null {
    if (!this.data) return null;
    const by = this.data.byAccountStatus;
    if (c.value === null)
      return Object.values(by).reduce((a, b) => a + (b ?? 0), 0);
    return by[c.value] ?? 0;
  }

  go(p: number) {
    if (p < 1 || p > this.pages) return;
    this.page = p;
    void this.load();
  }

  statusLabel(s: PausedAccountStatus) {
    return s === 'DELETED'
      ? 'Eliminada'
      : s === 'EXPIRED'
        ? 'Vencida'
        : s === 'INACTIVE'
          ? 'Inactiva'
          : 'Activa';
  }

  statusClass(s: PausedAccountStatus) {
    return s === 'DELETED'
      ? 'badge-error badge-outline'
      : s === 'EXPIRED'
        ? 'badge-warning badge-outline'
        : s === 'INACTIVE'
          ? 'badge-ghost'
          : 'badge-success badge-outline';
  }

  /** Texto del aviso que se muestra al confirmar */
  get confirmMessage(): string {
    const s = this.toClose;
    if (!s) return '';
    const dias = s.daysLeft ?? 0;
    const extra =
      s.accountStatus === 'ACTIVE'
        ? 'Los días pendientes vuelven al inventario.'
        : 'La cuenta no está activa: no se devuelve nada al inventario.';
    return `Se cierra la venta de <strong>${s.customerName ?? 'cliente'}</strong> en <strong>${s.accountEmail}</strong> (perfil ${s.profileNo}). Se le debían <strong>${dias} día${dias === 1 ? '' : 's'}</strong>; al vaciar el perfil esa deuda deja de contarse. ${extra}`;
  }

  askClose(s: PausedSaleDTO) {
    this.toClose = s;
  }

  async confirmClose() {
    const s = this.toClose;
    if (!s) return;
    this.closing = true;
    try {
      await this.api.empty(s.id);
      this.toClose = null;
      this.toast.success('Perfil vaciado: la venta quedó cerrada.');
      await this.load(true);
      // si era la última de la página y hay una anterior, retrocede
      if (this.data && this.data.items.length === 0 && this.page > 1) {
        this.page--;
        await this.load(true);
      }
    } catch (e) {
      this.toClose = null;
      this.toast.error(parseApiError(e));
      await this.load(true);
    } finally {
      this.closing = false;
    }
  }
}
