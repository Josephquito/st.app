import { Component, HostListener, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../services/auth.service';
import {
  SuppliersService,
  SupplierDTO,
  SupplierSortBy,
  SortOrder,
} from '../../services/suppliers.service';
import { parseApiError } from '../../utils/error.utils';
import { agoLabel } from '../../utils/date.utils';

import { CreateSupplierModal } from '../../modales/suppliers/create-supplier/create-supplier.modal';
import { EditSupplierModal } from '../../modales/suppliers/edit-supplier/edit-supplier.modal';
import { SupplierDrawerComponent } from '../../components/supplier-drawer/supplier-drawer.component';
import { ConfirmActionModal } from '../../modales/confirmacion/confirm-action/confirm-action.modal';

@Component({
  selector: 'app-suppliers-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    CreateSupplierModal,
    EditSupplierModal,
    SupplierDrawerComponent,
    ConfirmActionModal,
  ],
  templateUrl: './suppliers.page.html',
  styleUrls: ['./suppliers.page.css'],
})
export class SuppliersPage implements OnInit {
  api = inject(SuppliersService);
  auth = inject(AuthService);

  loading = false;
  errorMessage = '';
  suppliers: SupplierDTO[] = [];

  // Paginación
  currentPage = 1;
  totalPages = 1;
  total = 0;
  readonly pageSize = 50;

  // Búsqueda y orden
  search = '';
  sortBy: SupplierSortBy = 'name';
  sortOrder: SortOrder = 'asc';
  private searchTimer: any;

  readonly sortOptions: { value: SupplierSortBy; label: string }[] = [
    { value: 'name', label: 'Por nombre' },
    { value: 'lastPurchaseAt', label: 'Última compra' },
    { value: 'activeAccounts', label: 'Cuentas activas' },
    { value: 'totalPurchased', label: 'Total comprado' },
  ];

  // Modales
  createOpen = false;
  editOpen = false;
  deleteOpen = false;
  selected: SupplierDTO | null = null;
  loadingDelete = false;

  // Drawer
  drawerSupplier: SupplierDTO | null = null;

  // Menú contextual
  menuOpen = false;
  menuSupplier: SupplierDTO | null = null;
  menuX = 0;
  menuY = 0;
  menuDirection: 'down' | 'up' = 'down';

  get canCreate() {
    return this.auth.hasPermission('SUPPLIERS:CREATE');
  }
  get canUpdate() {
    return this.auth.hasPermission('SUPPLIERS:UPDATE');
  }
  get canDelete() {
    return this.auth.hasPermission('SUPPLIERS:DELETE');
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
        sortBy: this.sortBy,
        sortOrder: this.sortOrder,
        page,
        limit: this.pageSize,
      });
      if (seq !== this.loadSeq) return; // llegó una respuesta más nueva: esta se descarta
      this.suppliers = res.data;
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

  // ======================
  // Búsqueda, orden, paginación
  // ======================
  onSearchChange() {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(1), 350);
  }

  /** Enter busca al instante, sin esperar el retardo */
  searchNow() {
    clearTimeout(this.searchTimer);
    this.load(1);
  }

  clearSearch() {
    this.search = '';
    clearTimeout(this.searchTimer);
    this.load(1);
  }

  onSortChange() {
    this.load(1);
  }

  toggleSort(field: SupplierSortBy) {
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

  get rangeFrom() {
    return this.total === 0 ? 0 : (this.currentPage - 1) * this.pageSize + 1;
  }
  get rangeTo() {
    return Math.min(this.currentPage * this.pageSize, this.total);
  }

  readonly skeletonRows = Array.from({ length: 8 }, (_, i) => i);

  /** Inicial para el avatar */
  initial(s: SupplierDTO): string {
    const m = (s.name || '?').trim().match(/[\p{L}\p{N}]/u);
    return (m ? m[0] : '?').toUpperCase();
  }

  /** "hoy", "ayer", "hace 3 días"… (fecha sin hora: ver `agoLabel`) */
  ago(iso?: string | null): string {
    return agoLabel(iso, true);
  }

  // ======================
  // Drawer
  // ======================
  openDrawer(s: SupplierDTO) {
    this.closeMenu();
    this.drawerSupplier = s;
  }

  closeDrawer() {
    this.drawerSupplier = null;
  }

  private syncDrawer() {
    if (!this.drawerSupplier) return;
    const refreshed = this.suppliers.find(
      (s) => s.id === this.drawerSupplier!.id,
    );
    if (refreshed) this.drawerSupplier = { ...refreshed };
  }

  // ======================
  // Menú contextual
  // ======================
  toggleMenu(s: SupplierDTO, ev: MouseEvent) {
    ev.stopPropagation();

    if (this.menuOpen && this.menuSupplier?.id === s.id) {
      this.closeMenu();
      return;
    }

    const target = ev.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();

    const menuWidth = 192; // w-48
    const approxMenuHeight = 110; // solo para decidir si abre arriba o abajo
    const padding = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // menuX es el borde derecho del menú (se usa translateX(-100%))
    let x = rect.right;
    if (x > vw - padding) x = vw - padding;
    if (x < menuWidth + padding) x = menuWidth + padding;

    const openUp = rect.bottom + approxMenuHeight > vh - padding;

    this.menuX = x;
    this.menuY = openUp ? rect.top : rect.bottom;
    this.menuDirection = openUp ? 'up' : 'down';
    this.menuSupplier = s;
    this.menuOpen = true;
  }

  closeMenu() {
    this.menuOpen = false;
    this.menuSupplier = null;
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

  // ======================
  // Acciones
  // ======================
  openCreate() {
    this.closeAll();
    this.createOpen = true;
  }

  openEdit(s: SupplierDTO) {
    this.closeAll();
    this.selected = s;
    this.editOpen = true;
  }

  confirmDelete(s: SupplierDTO) {
    this.closeAll();
    this.selected = s;
    this.deleteOpen = true;
  }

  closeAll() {
    this.createOpen = false;
    this.editOpen = false;
    this.deleteOpen = false;
    this.selected = null;
    this.closeMenu();
  }

  // ======================
  // Eventos de modales
  // ======================
  onCreated() {
    this.closeAll();
    this.load(this.currentPage);
  }

  onUpdated() {
    this.closeAll();
    this.load(this.currentPage).then(() => this.syncDrawer());
  }

  // Autosave de notas desde el drawer: sin recargar, solo actualiza el arreglo local
  onNotesUpdated(notes: string, supplierId: number) {
    this.suppliers = this.suppliers.map((s) =>
      s.id === supplierId ? { ...s, notes } : s,
    );
    if (this.drawerSupplier?.id === supplierId) {
      this.drawerSupplier = { ...this.drawerSupplier, notes };
    }
  }

  async onDeleteConfirm() {
    if (!this.selected) return;
    this.loadingDelete = true;
    try {
      await this.api.remove(this.selected.id);
      this.closeAll();
      this.closeDrawer();
      // Si era el último de la página, retrocede una
      const page =
        this.suppliers.length === 1 && this.currentPage > 1
          ? this.currentPage - 1
          : this.currentPage;
      this.load(page);
    } catch (e: any) {
      this.closeAll();
      this.errorMessage = parseApiError(e);
    } finally {
      this.loadingDelete = false;
    }
  }
}
