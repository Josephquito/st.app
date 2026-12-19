import { Component, HostListener, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../services/auth.service';
import {
  CustomersService,
  CustomerDTO,
  CustomerStatusFilter,
  CustomerSortBy,
  SortOrder,
} from '../../services/customers.service';
import { parseApiError } from '../../utils/error.utils';

import { CreateCustomerModal } from '../../modales/customers/create-customer/create-customer.modal';
import { EditCustomerModal } from '../../modales/customers/edit-customer/edit-customer.modal';
import { DeleteCustomerModal } from '../../modales/customers/delete-customer/delete-customer.modal';
import { ImportExportCustomerModal } from '../../modales/customers/import-export-customer/import-export-customer.modal';
import { CustomerDrawerComponent } from '../../components/customer-drawer/customer-drawer.component';
import { StatusPipe } from '../../pipes/status.pipe';

@Component({
  selector: 'app-customers-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    CreateCustomerModal,
    EditCustomerModal,
    DeleteCustomerModal,
    ImportExportCustomerModal,
    CustomerDrawerComponent,
    StatusPipe,
  ],
  templateUrl: './customers.page.html',
  styleUrls: ['./customers.page.css'],
})
export class CustomersPage implements OnInit {
  api = inject(CustomersService);
  auth = inject(AuthService);

  loading = false;
  errorMessage = '';
  customers: CustomerDTO[] = [];

  // Paginación
  currentPage = 1;
  totalPages = 1;
  total = 0;
  readonly pageSize = 50;

  // Filtros y orden
  search = '';
  statusFilter: CustomerStatusFilter | '' = '';
  sortBy: CustomerSortBy = 'name';
  sortOrder: SortOrder = 'asc';

  // Debounce search
  private searchTimer: any;

  // Modales
  createOpen = false;
  editOpen = false;
  deleteOpen = false;
  importExportOpen = false;
  selected: CustomerDTO | null = null;

  // Drawer
  drawerOpen = false;
  drawerCustomer: CustomerDTO | null = null;

  // Menú contextual
  menuOpen = false;
  menuCustomer: CustomerDTO | null = null;
  menuX = 0;
  menuY = 0;
  menuDirection: 'down' | 'up' = 'down';

  readonly statusOptions: {
    value: CustomerStatusFilter | '';
    label: string;
  }[] = [
    { value: '', label: 'Todos' },
    { value: 'ACTIVE', label: 'Activos' },
    { value: 'IN_REPLACEMENT', label: 'En reposición' },
    { value: 'EXPIRED', label: 'Vencidos' },
    { value: 'INACTIVE', label: 'Inactivos' },
    { value: 'PROSPECT', label: 'Prospectos' },
  ];

  readonly sortOptions: { value: CustomerSortBy; label: string }[] = [
    { value: 'name', label: 'Por nombre' },
    { value: 'lastPurchaseAt', label: 'Última compra' },
    { value: 'lastContactAt', label: 'Último contacto' },
    { value: 'createdAt', label: 'Creado en' },
    { value: 'balance', label: 'Saldo' },
  ];

  get canCreate() {
    return this.auth.hasPermission('CUSTOMERS:CREATE');
  }
  get canRead() {
    return this.auth.hasPermission('CUSTOMERS:READ');
  }
  get canUpdate() {
    return this.auth.hasPermission('CUSTOMERS:UPDATE');
  }
  get canDelete() {
    return this.auth.hasPermission('CUSTOMERS:DELETE');
  }

  ngOnInit() {
    this.load();
  }

  private loadSeq = 0;
  /** true la primera vez (esqueleto); luego se conserva la tabla mientras recarga */
  firstLoad = true;

  async load(page = 1) {
    const seq = ++this.loadSeq;
    this.loading = true;
    this.errorMessage = '';
    this.currentPage = page;
    try {
      const res = await this.api.findAll({
        search: this.search || undefined,
        status: this.statusFilter || undefined,
        sortBy: this.sortBy,
        sortOrder: this.sortOrder,
        page,
        limit: this.pageSize,
      });
      if (seq !== this.loadSeq) return; // llegó una respuesta más nueva: esta se descarta
      this.customers = res.data;
      this.total = res.meta.total;
      this.totalPages = res.meta.totalPages;
    } catch (e: any) {
      if (seq !== this.loadSeq) return;
      this.errorMessage = parseApiError(e);
    } finally {
      if (seq === this.loadSeq) {
        this.loading = false;
        this.firstLoad = false;
      }
    }
  }

  onSearchChange() {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(1), 350);
  }

  onFilterChange() {
    this.load(1);
  }

  setStatus(value: CustomerStatusFilter | '') {
    if (this.statusFilter === value) return;
    this.statusFilter = value;
    this.load(1);
  }

  clearSearch() {
    this.search = '';
    clearTimeout(this.searchTimer);
    this.load(1);
  }

  /** Enter busca al instante, sin esperar el retardo */
  searchNow() {
    clearTimeout(this.searchTimer);
    this.load(1);
  }

  get hasFilters() {
    return !!(this.search || this.statusFilter);
  }

  clearFilters() {
    this.search = '';
    this.statusFilter = '';
    clearTimeout(this.searchTimer);
    this.load(1);
  }

  get rangeFrom() {
    return this.total === 0 ? 0 : (this.currentPage - 1) * this.pageSize + 1;
  }
  get rangeTo() {
    return Math.min(this.currentPage * this.pageSize, this.total);
  }

  readonly skeletonRows = Array.from({ length: 10 }, (_, i) => i);

  /** Inicial para el avatar */
  initial(c: CustomerDTO): string {
    const t = (c.whatsappName || c.name || '?').trim();
    const m = t.match(/[\p{L}\p{N}]/u);
    return (m ? m[0] : '?').toUpperCase();
  }

  /** "hoy", "ayer", "hace 3 días", "hace 2 meses"… para ver de un vistazo qué tan reciente es */
  ago(iso?: string | null, dateOnly = false): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const dayMs = 86_400_000;
    const a = dateOnly
      ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
      : new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const b = dateOnly
      ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
      : new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const days = Math.round((b - a) / dayMs);
    if (days <= 0) return 'hoy';
    if (days === 1) return 'ayer';
    if (days < 30) return `hace ${days} días`;
    if (days < 365) {
      const m = Math.floor(days / 30);
      return `hace ${m} ${m === 1 ? 'mes' : 'meses'}`;
    }
    const y = Math.floor(days / 365);
    return `hace ${y} ${y === 1 ? 'año' : 'años'}`;
  }

  toggleSort(field: CustomerSortBy) {
    if (this.sortBy === field) {
      this.sortOrder = this.sortOrder === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortBy = field;
      this.sortOrder = 'asc';
    }
    this.load(1);
  }

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages) return;
    this.load(page);
  }

  // ── Drawer ────────────────────────────────────────────────────────────────

  openDrawer(c: CustomerDTO) {
    this.closeMenu();
    this.drawerCustomer = c;
    this.drawerOpen = true;
  }

  closeDrawer() {
    this.drawerOpen = false;
    this.drawerCustomer = null;
  }

  onDrawerNotesUpdated(event: { notes: string; customerId: number }) {
    const c = this.customers.find((x) => x.id === event.customerId);
    if (c) c.notes = event.notes;
  }

  onDrawerEdit(c: CustomerDTO) {
    this.drawerOpen = false;
    this.openEdit(c);
  }

  onDrawerDelete(c: CustomerDTO) {
    this.drawerOpen = false;
    this.confirmDelete(c);
  }

  // ── Menú contextual ───────────────────────────────────────────────────────

  toggleMenu(c: CustomerDTO, ev: MouseEvent) {
    ev.stopPropagation();

    if (this.menuOpen && this.menuCustomer?.id === c.id) {
      this.closeMenu();
      return;
    }

    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();

    const menuWidth = 192; // w-48
    const approxMenuHeight = 120; // aproximado, solo para decidir arriba/abajo
    const padding = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Se ancla al borde derecho del botón porque usamos translateX(-100%)
    let x = rect.right;

    if (x > vw - padding) x = vw - padding;
    if (x < menuWidth + padding) x = menuWidth + padding;

    const openUp = rect.bottom + approxMenuHeight > vh - padding;

    this.menuX = x;
    this.menuY = openUp ? rect.top : rect.bottom;
    this.menuDirection = openUp ? 'up' : 'down';
    this.menuCustomer = c;
    this.menuOpen = true;
  }

  closeMenu() {
    this.menuOpen = false;
    this.menuCustomer = null;
  }

  @HostListener('document:click')
  onDocClick() {
    this.closeMenu();
  }

  @HostListener('window:scroll')
  onScroll() {
    this.closeMenu();
  }

  @HostListener('window:resize')
  onResize() {
    this.closeMenu();
  }

  // ── Acciones modales ──────────────────────────────────────────────────────

  openCreate() {
    this.closeAll();
    this.createOpen = true;
  }
  openImportExport() {
    this.closeAll();
    this.importExportOpen = true;
  }

  openEdit(c: CustomerDTO) {
    this.closeAll();
    this.selected = c;
    this.editOpen = true;
  }
  confirmDelete(c: CustomerDTO) {
    this.closeAll();
    this.selected = c;
    this.deleteOpen = true;
  }

  closeAll() {
    this.createOpen = false;
    this.editOpen = false;
    this.deleteOpen = false;
    this.importExportOpen = false;
    this.drawerOpen = false;
    this.drawerCustomer = null;
    this.selected = null;
    this.closeMenu();
  }

  onCreated() {
    this.closeAll();
    this.load(1);
  }
  onUpdated() {
    this.closeAll();
    this.load(this.currentPage);
  }
  onDeleted() {
    this.closeAll();
    this.load(1);
  }
  onImported() {
    this.closeAll();
    this.load(1);
  }
}
