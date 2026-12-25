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
  UpdateStreamingAccountDto,
  AccountPurchase,
} from '../../../services/streaming-accounts.service';
import {
  SuppliersService,
  SupplierDTO,
} from '../../../services/suppliers.service';
import { StreamingPlatformDTO } from '../../../services/streaming-platforms.service';
import { CreateSupplierModal } from '../../suppliers/create-supplier/create-supplier.modal';
import { parseApiError } from '../../../utils/error.utils';
import {
  todayISO,
  parseISODate,
  toISODate,
  addDays,
  addMonths,
} from '../../../utils/date.utils';

@Component({
  selector: 'app-edit-account-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, CreateSupplierModal],
  templateUrl: './edit-account.modal.html',
  styleUrls: ['../accounts.modal.css'],
})
export class EditAccountModal implements OnChanges {
  api = inject(StreamingAccountsService);
  suppliersApi = inject(SuppliersService);

  @Input() open = false;
  @Input() account: StreamingAccountDTO | null = null;
  @Input() platforms: StreamingPlatformDTO[] = [];

  @Output() close = new EventEmitter<void>();
  /** Con la cuenta ya actualizada (editar datos), o sin valor (se corrigió el costo: refrescar la fila) */
  @Output() updated = new EventEmitter<StreamingAccountDTO | void>();

  loading = false;
  errorMessage = '';

  /** Proveedores en memoria entre aperturas: el modal no espera a la red para mostrarse */
  private static suppliersCache: SupplierDTO[] | null = null;
  suppliers: SupplierDTO[] = [];
  suppliersLoading = false;
  private supplierTouched = false;
  private wasOpen = false;
  /** Valores con los que se abrió el modal: al guardar solo se envía lo que cambió */
  private orig = {
    supplierId: null as number | null,
    email: '',
    password: '',
    notes: '',
    purchaseDate: '',
  };

  platformId: number | null = null;
  supplierId: number | null = null;

  supplierQuery = '';
  supplierDropdownOpen = false;
  supplierMatches: SupplierDTO[] = [];
  createSupplierOpen = false;

  email = '';
  password = '';
  profilesTotal = 0;
  purchaseDate = '';
  cutoffDate = '';
  notes = '';
  status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE';

  periodMonths: 1 | 3 | 6 | 12 | null = null;
  periodDays: number | null = null;

  /**
   * Cuenta con renovaciones: "Editar" cambia la compra VIGENTE (la que cubre hoy), no siempre la inicial.
   * Se pide en segundo plano al abrir; sin renovaciones no cambia nada.
   */
  segment: AccountPurchase | null = null;
  hasRenewals = false;
  private datesTouched = false;

  correctCostValue = '';
  loadingCorrectCost = false;
  correctCostError = '';
  correctCostSuccess = false;

  // =========================
  // Lifecycle
  // =========================
  ngOnChanges() {
    this.errorMessage = '';
    // Solo al abrir: los datos salen de la fila que ya tiene la tabla (sin esperar a la red)
    if (this.open && this.account && !this.wasOpen) {
      this.supplierTouched = false;
      this.suppliers = EditAccountModal.suppliersCache ?? [];
      this.hydrateFromAccount(this.account);
      this.refreshSupplierMatches();
      void this.loadSuppliers(); // en segundo plano, solo alimenta el buscador
      void this.loadCurrentPurchase(this.account.id);
    }
    this.wasOpen = this.open;
  }

  private hydrateFromAccount(a: StreamingAccountDTO) {
    this.supplierId = a.supplierId ?? (a as any)?.supplier?.id ?? null;
    this.email = a.email ?? '';
    this.password = (a as any)?.password ?? '';
    this.profilesTotal = a.profilesTotal ?? 0;
    this.purchaseDate = this.toDateInput((a as any)?.purchaseDate);
    this.cutoffDate = this.toDateInput((a as any)?.cutoffDate);
    this.notes = (a as any)?.notes ?? '';
    this.status = ((a as any)?.status ?? 'ACTIVE') as any;
    this.periodMonths = null;
    this.periodDays = null;
    this.segment = null;
    this.hasRenewals = false;
    this.datesTouched = false;

    if (this.supplierId) {
      this.supplierQuery =
        this.getSupplierLabelById(this.supplierId) ||
        (a as any)?.supplier?.name ||
        '';
    } else {
      this.supplierQuery = '';
    }

    if (!this.purchaseDate) this.purchaseDate = todayISO();

    this.orig = {
      supplierId: this.supplierId,
      email: this.email,
      password: this.password,
      notes: this.notes.trim(),
      purchaseDate: this.purchaseDate,
    };

    this.correctCostValue = '';
    this.correctCostError = '';
    this.correctCostSuccess = false;
  }

  /** Si la cuenta tiene renovaciones, los campos de fecha pasan a ser los de la compra vigente */
  private async loadCurrentPurchase(accountId: number) {
    try {
      const list = await this.api.purchases(accountId);
      if (!this.open || this.account?.id !== accountId || list.length < 2)
        return;
      const cur = list.find((p) => p.current) ?? list[0];
      this.hasRenewals = true;
      this.segment = cur;
      if (this.datesTouched) return; // ya empezaron a escribir: no se les pisa
      this.purchaseDate = this.toDateInput(cur.purchaseDate);
      this.orig.purchaseDate = this.purchaseDate;
      this.cutoffDate = this.toDateInput(cur.periodEnd);
    } catch {
      /* se queda con los datos de la fila */
    }
  }

  /** Días que se conservan si solo cambian la fecha: los de la compra vigente */
  private get baseDays(): number | null {
    return this.segment?.durationDays ?? this.account?.durationDays ?? null;
  }

  /** Dónde arranca el período: en una renovación, no antes del corte que ya tenía la cuenta */
  private startFor(purchaseISO: string): Date | null {
    const p = parseISODate(purchaseISO);
    const prev = this.segment?.previousCutoff
      ? parseISODate(this.toDateInput(this.segment.previousCutoff))
      : null;
    if (p && prev && this.segment?.kind === 'RENEWAL')
      return p > prev ? p : prev;
    return p;
  }

  // =========================
  // Suppliers
  // =========================
  async loadSuppliers() {
    this.suppliersLoading = !EditAccountModal.suppliersCache;
    try {
      this.suppliers = await this.suppliersApi.options();
      EditAccountModal.suppliersCache = this.suppliers;
      // el nombre completo (con contacto) reemplaza al provisional, si no lo están tocando
      if (this.open && this.supplierId && !this.supplierTouched)
        this.supplierQuery =
          this.getSupplierLabelById(this.supplierId) || this.supplierQuery;
      this.refreshSupplierMatches();
    } catch {
      /* se queda con lo que había */
    } finally {
      this.suppliersLoading = false;
    }
  }

  onSupplierQueryChange() {
    this.supplierTouched = true;
    this.supplierDropdownOpen = true;
    this.refreshSupplierMatches();
    const q = this.supplierQuery.trim().toLowerCase();
    if (this.supplierId) {
      const current = this.suppliers.find((x) => x.id === this.supplierId);
      const label = current
        ? `${current.name ?? ''} ${current.contact ?? ''}`.trim().toLowerCase()
        : '';
      if (q && !label.includes(q)) this.supplierId = null;
    }
  }

  refreshSupplierMatches() {
    const q = this.supplierQuery.trim().toLowerCase();
    if (!q) {
      this.supplierMatches = [];
      return;
    }
    this.supplierMatches = this.suppliers
      .filter((s) =>
        `${s.name ?? ''} ${s.contact ?? ''}`.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }

  selectSupplier(s: SupplierDTO) {
    this.supplierTouched = true;
    this.supplierId = s.id;
    this.supplierQuery = this.getSupplierLabel(s);
    this.supplierDropdownOpen = false;
    this.supplierMatches = [];
  }

  onSupplierBlur() {
    setTimeout(() => {
      this.supplierDropdownOpen = false;
    }, 120);
  }

  openCreateSupplier() {
    this.supplierDropdownOpen = false;
    this.createSupplierOpen = true;
  }

  async onSupplierCreated(supplier: SupplierDTO) {
    this.createSupplierOpen = false;
    await this.loadSuppliers();
    this.selectSupplier(supplier);
  }

  onSupplierEnter(event: Event) {
    (event as KeyboardEvent).preventDefault();
    if (this.suppliersLoading) return;
    if (this.supplierId) {
      this.supplierDropdownOpen = false;
      return;
    }
    if (this.supplierMatches.length > 0)
      this.selectSupplier(this.supplierMatches[0]);
  }

  trackSupplier = (_: number, s: SupplierDTO) => s.id;

  getSupplierLabel(s: SupplierDTO): string {
    const name = (s.name ?? '').trim();
    const contact = (s.contact ?? '').trim();
    if (name && contact && contact !== name) return `${name} · ${contact}`;
    return name || contact || `#${s.id}`;
  }

  getSupplierLabelById(id: number): string {
    const s = this.suppliers.find((x) => x.id === id);
    return s ? this.getSupplierLabel(s) : '';
  }

  // =========================
  // Corrección de costo
  // =========================
  onCorrectCostChange(value: string) {
    if (value == null) {
      this.correctCostValue = '';
      return;
    }
    let s = value.replace(/[^0-9.,]/g, '');
    if (s.includes(',') && s.includes('.'))
      s = s.replace(/\./g, '').replace(',', '.');
    if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.');
    const parts = s.split('.');
    if (parts.length > 2) s = parts.shift()! + '.' + parts.join('');
    this.correctCostValue = s;
  }

  async submitCorrectCost() {
    if (!this.account || !this.correctCostValue) return;
    this.correctCostError = '';
    this.correctCostSuccess = false;
    this.loadingCorrectCost = true;
    try {
      await this.api.correctCost(this.account.id, {
        totalCost: this.correctCostValue,
      });
      this.correctCostSuccess = true;
      this.correctCostValue = '';
      this.updated.emit(); // sin cuenta: la página refresca la fila
    } catch (e: any) {
      this.correctCostError = parseApiError(e);
    } finally {
      this.loadingCorrectCost = false;
    }
  }

  // =========================
  // Fechas y período
  // =========================
  private toDateInput(v: any): string {
    if (!v) return '';
    const datePart = String(v).split('T')[0];
    return /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart : '';
  }

  onPeriodMonthsChange(value: any) {
    const v = value === null ? null : Number(value);
    this.periodMonths =
      v === 1 || v === 3 || v === 6 || v === 12 ? (v as 1 | 3 | 6 | 12) : null;
    if (this.periodMonths !== null) this.periodDays = null;
    this.recalcCutoffDate();
  }

  onPeriodDaysChange(value: any) {
    const raw = value === '' || value === null ? null : Number(value);
    if (!Number.isFinite(raw as number) || (raw as number) < 1) {
      this.periodDays = null;
      this.recalcCutoffDate();
      return;
    }
    this.periodDays = raw as number;
    this.periodMonths = null;
    this.recalcCutoffDate();
  }

  private recalcCutoffDate() {
    this.datesTouched = true;
    const base = this.startFor(this.purchaseDate);
    if (!base) {
      this.cutoffDate = '';
      return;
    }
    const days = Number(this.periodDays);
    if (Number.isFinite(days) && days >= 1) {
      this.cutoffDate = toISODate(addDays(base, days));
      return;
    }
    if (this.periodMonths !== null) {
      const end = addMonths(base, this.periodMonths);
      this.cutoffDate = toISODate(end);
      return;
    }
    // Si no hay período nuevo, recalcula con los días de la compra vigente
    if (this.baseDays) {
      this.cutoffDate = toISODate(addDays(base, this.baseDays));
    }
  }

  // =========================
  // Modal
  // =========================
  onClose() {
    this.errorMessage = '';
    this.supplierDropdownOpen = false;
    this.supplierMatches = [];
    this.createSupplierOpen = false;
    this.correctCostValue = '';
    this.correctCostError = '';
    this.correctCostSuccess = false;
    this.loadingCorrectCost = false;
    this.close.emit();
  }

  async submit(): Promise<void> {
    if (!this.account) return;
    this.errorMessage = '';

    if (!this.supplierId) {
      this.errorMessage = 'Selecciona o crea un proveedor.';
      return;
    }
    if (!this.email.trim()) {
      this.errorMessage = 'Email requerido.';
      return;
    }
    if (!this.purchaseDate) {
      this.errorMessage = 'Fecha de compra requerida.';
      return;
    }

    // Solo lo que cambió (lo común, sin tocar fechas, es mucho más rápido en el servidor)
    const dto: UpdateStreamingAccountDto = {};
    if (this.supplierId !== this.orig.supplierId)
      dto.supplierId = this.supplierId;
    if (this.email.trim() !== this.orig.email) dto.email = this.email.trim();
    if (this.password !== this.orig.password) {
      if (!this.password) {
        this.errorMessage = 'La clave no puede quedar vacía.';
        return;
      }
      dto.password = this.password;
    }
    if (this.notes.trim() !== this.orig.notes)
      dto.notes = this.notes.trim() ? this.notes.trim() : null;
    if (this.purchaseDate !== this.orig.purchaseDate)
      dto.purchaseDate = this.purchaseDate;
    // período: meses de calendario o días exactos (el corte lo calcula el back); sin período nuevo
    // y con otra fecha de compra se conservan los mismos días
    if (this.periodMonths !== null) dto.periodMonths = this.periodMonths;
    else if (
      Number.isFinite(Number(this.periodDays)) &&
      Number(this.periodDays) >= 1
    )
      dto.durationDays = Math.floor(Number(this.periodDays));

    if (Object.keys(dto).length === 0) {
      this.onClose(); // nada cambió: no hay nada que enviar
      return;
    }

    this.loading = true;
    try {
      const fresh = await this.api.update(this.account.id, dto);
      this.updated.emit(fresh);
      this.onClose();
    } catch (e: any) {
      this.errorMessage = parseApiError(e);
    } finally {
      this.loading = false;
    }
  }

  onPurchaseDateChange() {
    this.datesTouched = true;
    const base = this.startFor(this.purchaseDate);
    if (!base) return;

    // Si el usuario seleccionó un período explícito, recalcula con ese
    if (this.periodDays !== null || this.periodMonths !== null) {
      this.recalcCutoffDate();
      return;
    }

    // Si no hay período, recalcula con los días de la compra vigente
    if (this.baseDays) {
      this.cutoffDate = toISODate(addDays(base, this.baseDays));
    }
  }

  getPlatformName(): string {
    const id = this.account?.platformId ?? (this.account as any)?.platform?.id;
    const p = this.platforms.find((x) => x.id === id);
    return p?.name ?? '—';
  }
}
