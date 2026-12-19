import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  GoogleContactsService,
  GoogleContactsStatus,
} from '../../services/google-contacts.service';
import { AgentPanelService, Feature } from '../../services/agent-panel.service';
import { CompanyContextService } from '../../services/company-context.service';
import { parseApiError } from '../../utils/error.utils';
import { ConfirmActionModal } from '../../modales/confirmacion/confirm-action/confirm-action.modal';

@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [CommonModule, ConfirmActionModal, RouterLink],
  templateUrl: './settings.page.html',
  styleUrls: ['./settings.page.css'],
})
export class SettingsPage implements OnInit {
  private googleApi = inject(GoogleContactsService);
  private panel = inject(AgentPanelService);
  private ctx = inject(CompanyContextService);

  // Google Contacts
  loadingStatus = false;
  status: GoogleContactsStatus | null = null;
  statusError = '';
  loadingSync = false;
  loadingDisconnect = false;
  disconnectOpen = false;

  // Módulos del asistente (kommo-agent)
  loadingFeatures = false;
  features: Feature[] = [];
  featuresError = '';
  togglingKey: string | null = null;

  // Toast
  toast: { message: string; type: 'success' | 'error' } | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  get companyId(): number {
    return this.ctx.companyId()!;
  }

  ngOnInit() {
    this.loadStatus();
    this.loadFeatures();
  }

  // ── Google Contacts ───────────────────────────────────────────────────────

  async loadStatus() {
    this.loadingStatus = true;
    this.statusError = '';
    try {
      this.status = await this.googleApi.getStatus(this.companyId);
    } catch (e: any) {
      this.statusError = parseApiError(e);
    } finally {
      this.loadingStatus = false;
    }
  }

  async connectGoogle() {
    try {
      await this.googleApi.connect(this.companyId);
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    }
  }

  async syncNow() {
    this.loadingSync = true;
    try {
      const result = await this.googleApi.sync(this.companyId);
      this.showToast(
        `Sincronización completa — importados: ${result.imported}, exportados: ${result.exported}, actualizados: ${result.updated}`,
        'success',
      );
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.loadingSync = false;
    }
  }

  openDisconnect() {
    this.disconnectOpen = true;
  }
  closeDisconnect() {
    this.disconnectOpen = false;
  }

  async confirmDisconnect() {
    this.loadingDisconnect = true;
    try {
      await this.googleApi.disconnect(this.companyId);
      this.disconnectOpen = false;
      this.showToast('Cuenta de Google desconectada.', 'success');
      await this.loadStatus();
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.loadingDisconnect = false;
    }
  }

  // ── Módulos del asistente ─────────────────────────────────────────────────

  async loadFeatures() {
    this.loadingFeatures = true;
    this.featuresError = '';
    try {
      this.features = await this.panel.listFeatures();
    } catch (e: any) {
      this.featuresError = parseApiError(e);
    } finally {
      this.loadingFeatures = false;
    }
  }

  async toggleFeature(f: Feature) {
    this.togglingKey = f.key;
    try {
      const updated = await this.panel.setFeature(f.key, !f.enabled);
      f.enabled = updated.enabled;
      this.showToast(
        `${f.name}: ${f.enabled ? 'encendido' : 'apagado'}.`,
        'success',
      );
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.togglingKey = null;
    }
  }

  private showToast(message: string, type: 'success' | 'error') {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast = { message, type };
    this.toastTimer = setTimeout(() => (this.toast = null), 4500);
  }
}
