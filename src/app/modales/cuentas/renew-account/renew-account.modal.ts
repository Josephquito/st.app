import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  StreamingAccountsService,
  StreamingAccountDTO,
  RenewAccountDto,
  AccountPurchase,
} from '../../../services/streaming-accounts.service';
import { parseApiError } from '../../../utils/error.utils';
import {
  todayISO,
  parseISODate,
  toISODate,
  addDays,
  addMonths,
  formatDisplay,
} from '../../../utils/date.utils';

const DAY_MS = 86_400_000;

/**
 * Renovar = "se compró un período más" de la MISMA cuenta (mismo correo, clave y proveedor).
 * Solo se pide el costo y cuánto se suma. La vista previa usa la misma regla que el back:
 * el período arranca en el corte actual (los días se suman) o, si la cuenta ya venció, en la fecha de compra.
 */
@Component({
  selector: 'app-renew-account-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './renew-account.modal.html',
})
export class RenewAccountModal implements OnChanges {
  api = inject(StreamingAccountsService);

  @Input() open = false;
  @Input() account: StreamingAccountDTO | null = null;
  /** Si viene, el modal CORRIGE esa renovación (la última) en vez de crear otra */
  @Input() renewal: AccountPurchase | null = null;

  @Output() close = new EventEmitter<void>();
  /** La cuenta ya renovada (el back la devuelve completa) */
  @Output() renewed = new EventEmitter<StreamingAccountDTO>();

  readonly monthOptions = [1, 3, 6, 12];
  readonly formatDisplay = formatDisplay;

  loading = false;
  errorMessage = '';

  totalCost = '';
  purchaseDate = '';
  periodMonths: number | null = 1;
  periodDays: number | null = null;

  private wasOpen = false;

  ngOnChanges() {
    if (this.open && this.account && !this.wasOpen) this.reset();
    this.wasOpen = this.open;
  }

  get isEdit(): boolean {
    return !!this.renewal;
  }

  private reset() {
    this.errorMessage = '';
    this.loading = false;
    if (this.renewal) {
      // Corregir: arranca con lo que tiene la renovación (días exactos; se pueden cambiar por meses)
      this.totalCost = String(Number(this.renewal.totalCost));
      this.purchaseDate = this.renewal.purchaseDate.split('T')[0];
      this.periodMonths = null;
      this.periodDays = this.renewal.durationDays;
      return;
    }
    this.totalCost = '';
    this.purchaseDate = todayISO();
    this.periodMonths = 1;
    this.periodDays = null;
  }

  // =========================
  // Vista previa (misma regla que el back)
  // =========================
  get currentCutoffISO(): string {
    // Corregir: el período arranca en el corte que tenía la cuenta ANTES de esta renovación
    const c = this.renewal
      ? this.renewal.previousCutoff
      : this.account?.cutoffDate;
    return (c ?? '').split('T')[0];
  }

  /** Días que le quedan a la cuenta hoy (negativo = vencida) */
  get daysLeft(): number | null {
    const c = parseISODate(this.currentCutoffISO);
    const t = parseISODate(todayISO());
    if (!c || !t) return null;
    return Math.round((c.getTime() - t.getTime()) / DAY_MS);
  }

  /** Inicio del período nuevo: el corte actual, o la fecha de compra si es posterior (cuenta vencida) */
  get startDate(): Date | null {
    const c = parseISODate(this.currentCutoffISO);
    const p = parseISODate(this.purchaseDate);
    if (!c || !p) return c ?? p;
    return p > c ? p : c;
  }

  get startsFromPurchase(): boolean {
    const c = parseISODate(this.currentCutoffISO);
    const p = parseISODate(this.purchaseDate);
    return !!c && !!p && p > c;
  }

  get newCutoff(): Date | null {
    const base = this.startDate;
    if (!base) return null;
    const days = Number(this.periodDays);
    if (this.periodMonths !== null) return addMonths(base, this.periodMonths);
    if (Number.isFinite(days) && days >= 1)
      return addDays(base, Math.floor(days));
    return null;
  }

  get newCutoffISO(): string {
    return this.newCutoff ? toISODate(this.newCutoff) : '';
  }

  /** Días que se suman (reales, entre el inicio y el corte nuevo) */
  get addedDays(): number {
    const s = this.startDate;
    const e = this.newCutoff;
    return s && e ? Math.round((e.getTime() - s.getTime()) / DAY_MS) : 0;
  }

  /** Estado actual de la cuenta en una frase corta */
  get currentLabel(): { text: string; cls: string } {
    const d = this.daysLeft;
    if (this.account?.status === 'INACTIVE')
      return { text: 'Inactiva', cls: 'badge-ghost' };
    if (d === null) return { text: '—', cls: 'badge-ghost' };
    if (d < 0) return { text: `Vencida hace ${-d}d`, cls: 'badge-error' };
    if (d === 0) return { text: 'Vence hoy', cls: 'badge-warning' };
    return {
      text: `Quedan ${d}d`,
      cls: d <= 3 ? 'badge-warning' : 'badge-success',
    };
  }

  /** Qué va a pasar, para que no sorprenda */
  get note(): string {
    if (this.renewal)
      return 'El corte de la cuenta se recalcula desde el corte que tenía antes de esta renovación. Solo se puede corregir la última.';
    if (this.account?.status === 'INACTIVE')
      return 'La cuenta está inactiva: se extiende el corte, pero sigue inactiva.';
    if (this.startsFromPurchase) {
      const back =
        this.account?.status === 'EXPIRED' &&
        this.newCutoff &&
        this.newCutoff >= parseISODate(todayISO())!;
      return back
        ? 'La cuenta está vencida: el período cuenta desde la fecha de compra, vuelve a activarse y se reanudan sus ventas pausadas.'
        : 'La cuenta está vencida: el período cuenta desde la fecha de compra.';
    }
    return 'Los días se suman al corte actual, como una compra más de la misma cuenta.';
  }

  // =========================
  // Entradas
  // =========================
  pickMonths(m: number) {
    this.periodMonths = m;
    this.periodDays = null;
  }

  onPeriodDaysChange(value: any) {
    const n = value === '' || value === null ? null : Number(value);
    if (n !== null && Number.isFinite(n) && n >= 1) {
      this.periodDays = Math.floor(n);
      this.periodMonths = null;
    } else {
      this.periodDays = null;
      this.periodMonths = this.periodMonths ?? 1;
    }
  }

  onTotalCostChange(value: string) {
    this.totalCost = this.normalizeDecimal(value);
  }

  private normalizeDecimal(value: string): string {
    if (!value) return '';
    let s = value.replace(/[^0-9.,]/g, '');
    if (s.includes(',') && s.includes('.'))
      s = s.replace(/\./g, '').replace(',', '.');
    if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.');
    const parts = s.split('.');
    if (parts.length > 2) s = parts.shift()! + '.' + parts.join('');
    return s;
  }

  // =========================
  // Modal
  // =========================
  onClose() {
    this.reset();
    this.close.emit();
  }

  async submit() {
    this.errorMessage = '';
    if (!this.account) return;
    if (this.totalCost === '' || isNaN(Number(this.totalCost))) {
      this.errorMessage =
        'Indica el costo de esta renovación (0 si fue gratis).';
      return;
    }
    if (!this.purchaseDate) {
      this.errorMessage = 'Fecha de compra requerida.';
      return;
    }
    if (!this.newCutoff) {
      this.errorMessage = 'Elige cuánto se renueva.';
      return;
    }

    const dto: RenewAccountDto = { totalCost: this.totalCost };
    if (this.periodMonths !== null) dto.periodMonths = this.periodMonths;
    else dto.durationDays = this.periodDays!;
    if (this.renewal) {
      if (this.purchaseDate !== this.renewal.purchaseDate.split('T')[0])
        dto.purchaseDate = this.purchaseDate;
    } else if (this.purchaseDate !== todayISO())
      dto.purchaseDate = this.purchaseDate;

    this.loading = true;
    try {
      const fresh = this.renewal?.id
        ? await this.api.correctRenewal(this.account.id, this.renewal.id, dto)
        : await this.api.renew(this.account.id, dto);
      this.renewed.emit(fresh);
      this.onClose();
    } catch (e: any) {
      this.errorMessage = parseApiError(e);
    } finally {
      this.loading = false;
    }
  }
}
