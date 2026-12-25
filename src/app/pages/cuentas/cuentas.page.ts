import { RouterLink } from '@angular/router';
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';

import { AuthService } from '../../services/auth.service';
import {
  StreamingPlatformsService,
  StreamingPlatformDTO,
} from '../../services/streaming-platforms.service';
import {
  StreamingAccountsService,
  StreamingAccountDTO,
  AccountListQuery,
} from '../../services/streaming-accounts.service';
import { parseApiError } from '../../utils/error.utils';

import { PlatformsTabsComponent } from '../../components/platforms-tabs/platforms-tabs.component';
import { AccountsTableComponent } from '../../components/accounts-table/accounts-table.component';

import { CreatePlatformModal } from '../../modales/cuentas/create-platform/create-platform.modal';
import { EditPlatformModal } from '../../modales/cuentas/edit-platform/edit-platform.modal';
import { DeletePlatformModal } from '../../modales/cuentas/delete-platform/delete-platform.modal';
import { CreateAccountModal } from '../../modales/cuentas/create-account/create-account.modal';
import { EditAccountModal } from '../../modales/cuentas/edit-account/edit-account.modal';
import { AccountDrawerComponent } from '../../components/account-drawer/account-drawer.component';
import { RenewAccountModal } from '../../modales/cuentas/renew-account/renew-account.modal';
import { ReplaceAccountModal } from '../../modales/cuentas/replace-account/replace-account.modal';
import { ChangePasswordModal } from '../../modales/cuentas/change-password/change-password.modal';
import { ChangeStatusModal } from '../../modales/cuentas/change-status/change-status.modal';
import { ConfirmActionModal } from '../../modales/confirmacion/confirm-action/confirm-action.modal';
import { ManageLabelsModal } from '../../modales/labels/manage-labels/manage-labels-modal';
import {
  StreamingLabelsService,
  StreamingLabelDTO,
} from '../../services/streaming-labels.service';

@Component({
  selector: 'app-cuentas-page',
  standalone: true,
  imports: [
    RouterLink,
    CommonModule,
    PlatformsTabsComponent,
    AccountsTableComponent,
    AccountDrawerComponent,
    CreatePlatformModal,
    EditPlatformModal,
    CreateAccountModal,
    EditAccountModal,
    DeletePlatformModal,
    RenewAccountModal,
    ReplaceAccountModal,
    ChangePasswordModal,
    ChangeStatusModal,
    ConfirmActionModal,
    ManageLabelsModal,
  ],
  templateUrl: './cuentas.page.html',
  styleUrls: ['./cuentas.page.css'],
})
export class CuentasPage implements OnInit {
  auth = inject(AuthService);
  platformsApi = inject(StreamingPlatformsService);
  accountsApi = inject(StreamingAccountsService);
  labelsApi = inject(StreamingLabelsService);

  loading = false;
  /** true solo hasta que llega la primera página (esqueleto); luego la tabla se atenúa al recargar */
  firstLoad = true;
  errorMessage = '';

  platforms: StreamingPlatformDTO[] = [];
  /** Página actual (ya filtrada, ordenada y paginada por el servidor) */
  accounts: StreamingAccountDTO[] = [];
  labels: StreamingLabelDTO[] = [];
  activePlatformId: number | null = null;

  // Paginación + consulta (búsqueda, filtros y orden los emite la tabla)
  currentPage = 1;
  totalPages = 1;
  total = 0;
  /**
   * "Todas las plataformas": páginas de 50. Con UNA plataforma elegida: todas sus cuentas de una vez,
   * sin paginar (el tope del servidor es 2000, muy por encima de lo que tiene una plataforma).
   */
  get pageSize(): number {
    return this.activePlatformId ? 2000 : 50;
  }
  /**
   * Búsqueda y filtros que emite la tabla. NO hay orden por columnas (decisión de producto):
   * el servidor siempre devuelve en orden de creación ascendente, la cuenta nueva va al final.
   */
  query: AccountListQuery = {};
  private loadSeq = 0;

  /**
   * Cuentas activas de la plataforma de la cuenta abierta (con perfiles): destinos para
   * "Reemplazar cuenta" y "Transferir venta". Se piden al abrir; ya no viaja toda la lista.
   */
  targetAccounts: StreamingAccountDTO[] = [];
  private targetsSeq = 0;

  createPlatformOpen = false;
  editPlatformOpen = false;
  deletePlatformOpen = false;
  selectedPlatform: StreamingPlatformDTO | null = null;

  createAccountOpen = false;
  editAccountOpen = false;
  viewAccountOpen = false;
  selectedAccount: StreamingAccountDTO | null = null;

  renewAccountOpen = false;
  replaceAccountOpen = false;
  changePasswordOpen = false;

  deleteAccountOpen = false;
  accountToDelete: StreamingAccountDTO | null = null;

  changeStatusOpen = false;
  loadingDelete = false;

  manageLabelsOpen = false;

  get canPlatformsCreate() {
    return this.auth.hasPermission('STREAMING_PLATFORMS:CREATE');
  }
  get canPlatformsRead() {
    return this.auth.hasPermission('STREAMING_PLATFORMS:READ');
  }
  get canPlatformsUpdate() {
    return this.auth.hasPermission('STREAMING_PLATFORMS:UPDATE');
  }
  get canPlatformsDelete() {
    return this.auth.hasPermission('STREAMING_PLATFORMS:DELETE');
  }
  get canAccountsCreate() {
    return this.auth.hasPermission('STREAMING_ACCOUNTS:CREATE');
  }
  get canAccountsRead() {
    return this.auth.hasPermission('STREAMING_ACCOUNTS:READ');
  }
  get canAccountsUpdate() {
    return this.auth.hasPermission('STREAMING_ACCOUNTS:UPDATE');
  }
  get canSalesCreate() {
    return this.auth.hasPermission('STREAMING_SALES:CREATE');
  }
  get canAccountsDelete() {
    return this.auth.hasPermission('STREAMING_ACCOUNTS:DELETE');
  }

  ngOnInit() {
    // plataformas, primera página y etiquetas se piden a la vez (antes las etiquetas esperaban)
    this.loadPlatforms();
    this.loadAccounts(1);
    this.loadLabels();
  }

  async loadPlatforms() {
    if (!this.canPlatformsRead) return;
    try {
      this.platforms = await this.platformsApi.findAll();
      if (
        this.activePlatformId &&
        !this.platforms.some((p) => p.id === this.activePlatformId)
      ) {
        this.activePlatformId = null;
        this.loadAccounts(1);
        this.loadLabels();
      }
    } catch (e: any) {
      this.errorMessage = parseApiError(e);
    }
  }

  /**
   * Pide UNA página al servidor. Si el usuario cambia filtros mientras llega una respuesta,
   * la vieja se descarta (`loadSeq`).
   * `silent`: refresco tras una acción; no atenúa la tabla ni mueve el scroll (las filas se
   * actualizan en su lugar porque el orden es fijo y se rastrean por id).
   */
  async loadAccounts(page = this.currentPage, silent = false): Promise<void> {
    if (!this.canAccountsRead) {
      this.firstLoad = false;
      return;
    }
    const seq = ++this.loadSeq;
    if (!silent) this.loading = true;
    this.errorMessage = '';
    try {
      const res = await this.accountsApi.findPage({
        ...this.query,
        platformId: this.activePlatformId ?? undefined,
        page,
        limit: this.pageSize,
      });
      if (seq !== this.loadSeq) return;
      // Si se eliminó la última cuenta de la última página, retrocede una
      if (res.data.length === 0 && page > 1 && res.meta.total > 0) {
        return this.loadAccounts(res.meta.totalPages, silent);
      }
      this.accounts = res.data;
      this.total = res.meta.total;
      this.totalPages = res.meta.totalPages;
      this.currentPage = res.meta.page;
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

  /** Refresco silencioso de la página actual (crear, eliminar, reemplazar: cambian varias filas o el total) */
  async load() {
    await this.loadAccounts(this.currentPage, true);
  }

  /**
   * Actualiza SOLO una fila (editar, renovar, cambiar clave, inactivar, vender un perfil): no recarga
   * la tabla ni la reordena ni la vuelve a filtrar; la fila se queda donde estaba aunque ya no
   * cumpla el filtro activo, para que el usuario no pierda de vista lo que acaba de tocar.
   */
  async refreshAccount(id: number | null | undefined) {
    if (!id) return this.load();
    try {
      const fresh = await this.accountsApi.findOne(id);
      this.accounts = this.accounts.map((a) =>
        a.id === id
          ? { ...fresh, platformId: fresh.platform?.id ?? a.platformId }
          : a,
      );
    } catch {
      await this.load(); // p. ej. la cuenta ya no existe
    }
  }

  async loadLabels() {
    try {
      this.labels = await this.labelsApi.findAll(
        this.activePlatformId ?? undefined,
      );
    } catch {
      this.labels = [];
    }
  }

  /** La tabla cambió búsqueda, filtros u orden → vuelve a la página 1 */
  onQueryChange(q: AccountListQuery) {
    this.query = q;
    this.loadAccounts(1);
  }

  onPageChange(page: number) {
    this.loadAccounts(page);
  }

  onFilterChange(id: number | null) {
    this.activePlatformId = id;
    this.loadAccounts(1); // plataforma nueva = contexto nuevo
    this.loadLabels();
  }

  /** Destinos (cuentas activas con perfiles) de la plataforma indicada, para los modales que los usan */
  async loadTargets(platformId: number | undefined | null) {
    const seq = ++this.targetsSeq;
    this.targetAccounts = [];
    if (!platformId) return;
    try {
      const list = await this.accountsApi.targets(platformId);
      if (seq === this.targetsSeq) this.targetAccounts = list;
    } catch {
      if (seq === this.targetsSeq) this.targetAccounts = [];
    }
  }

  openCreatePlatform() {
    this.closeAll();
    this.createPlatformOpen = true;
  }
  openCreateAccount() {
    this.closeAll();
    this.createAccountOpen = true;
  }

  onEditPlatform(p: StreamingPlatformDTO) {
    this.closeAll();
    this.selectedPlatform = p;
    this.editPlatformOpen = true;
  }

  onDeletePlatform(p: StreamingPlatformDTO) {
    this.closeAll();
    this.selectedPlatform = p;
    this.deletePlatformOpen = true;
  }

  onViewAccount(a: StreamingAccountDTO) {
    this.selectedAccount = a;
    this.viewAccountOpen = true;
    this.loadTargets(a.platform?.id ?? a.platformId); // para "Transferir venta" dentro del panel
  }

  onEditAccount(a: StreamingAccountDTO) {
    this.closeAll();
    this.selectedAccount = a;
    this.editAccountOpen = true;
  }

  closeAll() {
    this.createPlatformOpen = false;
    this.editPlatformOpen = false;
    this.deletePlatformOpen = false;
    this.selectedPlatform = null;
    this.createAccountOpen = false;
    this.editAccountOpen = false;
    this.viewAccountOpen = false;
    this.selectedAccount = null;
    this.renewAccountOpen = false;
    this.replaceAccountOpen = false;
    this.changePasswordOpen = false;
    this.deleteAccountOpen = false;
    this.accountToDelete = null;
    this.changeStatusOpen = false;
  }

  async onPlatformChanged() {
    this.closeAll();
    await Promise.all([this.loadPlatforms(), this.load()]); // ← CRUD, refresco silencioso
  }

  /** Crear/editar cuenta o cambio hecho desde el panel */
  /** Editar datos: el servidor ya devolvió la cuenta, se reemplaza esa fila sin pedirla otra vez */
  async onAccountEdited(fresh: StreamingAccountDTO | void) {
    if (!fresh) return this.refreshAccount(this.selectedAccount?.id);
    this.accounts = this.accounts.map((a) =>
      a.id === fresh.id
        ? { ...fresh, platformId: fresh.platform?.id ?? a.platformId }
        : a,
    );
  }

  async onAccountChanged() {
    const id = this.selectedAccount?.id; // null al crear una cuenta nueva
    if (!this.viewAccountOpen) this.closeAll();
    await (id ? this.refreshAccount(id) : this.load());
  }

  onRenewAccount(a: StreamingAccountDTO) {
    this.closeAll();
    this.selectedAccount = a;
    this.renewAccountOpen = true;
  }

  /** Renovar: el servidor devuelve la cuenta ya renovada, se reemplaza esa fila sin pedirla otra vez */
  onAccountRenewed(fresh: StreamingAccountDTO) {
    this.renewAccountOpen = false;
    this.selectedAccount = null;
    this.accounts = this.accounts.map((a) =>
      a.id === fresh.id
        ? { ...fresh, platformId: fresh.platform?.id ?? a.platformId }
        : a,
    );
  }

  onReplaceAccount(a: StreamingAccountDTO) {
    this.closeAll();
    this.selectedAccount = a;
    this.replaceAccountOpen = true;
  }

  /** Reemplazo de credenciales: solo cambia esa fila, sin recargar la tabla. */
  onAccountReplaced(fresh: StreamingAccountDTO) {
    this.replaceAccountOpen = false;
    this.selectedAccount = null;
    this.accounts = this.accounts.map((a) =>
      a.id === fresh.id
        ? { ...fresh, platformId: fresh.platform?.id ?? a.platformId }
        : a,
    );
  }

  onChangePassword(a: StreamingAccountDTO) {
    this.closeAll();
    this.selectedAccount = a;
    this.changePasswordOpen = true;
  }

  async onPasswordChanged() {
    const id = this.selectedAccount?.id;
    this.changePasswordOpen = false;
    this.selectedAccount = null;
    await this.refreshAccount(id);
  }

  async confirmDeleteAccount() {
    if (!this.accountToDelete) return;
    this.loadingDelete = true;
    try {
      await this.accountsApi.delete(this.accountToDelete.id);
      this.deleteAccountOpen = false;
      this.accountToDelete = null;
      await this.load();
    } catch (e: any) {
      this.errorMessage = parseApiError(e);
    } finally {
      this.loadingDelete = false;
    }
  }

  onDeleteAccount(a: StreamingAccountDTO) {
    this.closeAll();
    this.accountToDelete = a;
    this.deleteAccountOpen = true;
  }

  onChangeStatus(a: StreamingAccountDTO) {
    this.closeAll();
    this.selectedAccount = a;
    this.changeStatusOpen = true;
  }

  async onStatusChanged() {
    const id = this.selectedAccount?.id;
    this.changeStatusOpen = false;
    this.selectedAccount = null;
    await this.refreshAccount(id);
  }

  onManageLabels(p: StreamingPlatformDTO) {
    this.selectedPlatform = p;
    this.manageLabelsOpen = true;
  }
}
