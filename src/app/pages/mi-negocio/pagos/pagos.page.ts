import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { AgentPanelService, MetodoPago } from '../../../services/agent-panel.service';
import { parseApiError } from '../../../utils/error.utils';
import { ConfirmActionModal } from '../../../modales/confirmacion/confirm-action/confirm-action.modal';

type FormMetodo = {
  id?: number;
  codigo: string;
  orden: number;
  palabras: string; // separadas por coma
  mensaje: string;
};

@Component({
  selector: 'app-mi-negocio-pagos-page',
  standalone: true,
  imports: [CommonModule, FormsModule, ConfirmActionModal],
  templateUrl: './pagos.page.html',
})
export class MiNegocioPagosPage implements OnInit {
  private api = inject(AgentPanelService);

  loading = false;
  error = '';
  metodos: MetodoPago[] = [];

  comprobante = 'Claro me envias el comprobante';
  savingComprobante = false;

  form: FormMetodo | null = null;
  saving = false;
  borrar: MetodoPago | null = null;
  deleting = false;

  toast: { message: string; type: 'success' | 'error' } | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit() {
    this.load();
  }

  async load() {
    this.loading = true;
    this.error = '';
    try {
      const [metodos, config] = await Promise.all([
        this.api.listPaymentMethods(),
        this.api.listConfig(),
      ]);
      this.metodos = metodos;
      const c = config.find((x) => x.clave === 'mensaje_comprobante');
      if (c) this.comprobante = c.valor;
    } catch (e: any) {
      this.error = parseApiError(e);
    } finally {
      this.loading = false;
    }
  }

  async guardarComprobante() {
    if (!this.comprobante.trim()) return;
    this.savingComprobante = true;
    try {
      // sin trim del contenido interno: solo se limpian los bordes
      await this.api.saveConfig('mensaje_comprobante', this.comprobante.trim());
      this.showToast('Mensaje guardado.', 'success');
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.savingComprobante = false;
    }
  }

  nuevo() {
    const siguiente = this.metodos.reduce((m, x) => Math.max(m, x.orden), 0) + 1;
    this.form = {
      codigo: 'PAG' + String(siguiente).padStart(3, '0'),
      orden: siguiente,
      palabras: '',
      mensaje: '',
    };
  }

  editar(m: MetodoPago) {
    this.form = {
      id: m.id,
      codigo: m.codigo,
      orden: m.orden,
      palabras: m.palabrasClave.join(', '),
      mensaje: m.mensaje, // exacto, sin tocar
    };
  }

  get formValido() {
    return !!this.form && !!this.form.codigo.trim() && !!this.form.mensaje.trim();
  }

  async guardar() {
    const f = this.form;
    if (!f || !this.formValido) return;
    this.saving = true;
    try {
      const body = {
        codigo: f.codigo.trim(),
        orden: Number(f.orden) || 0,
        palabrasClave: f.palabras.split(',').map((x) => x.trim()).filter(Boolean),
        mensaje: f.mensaje, // se guarda tal cual (saltos de línea, emojis, espacios)
      };
      if (f.id) {
        const u = await this.api.updatePaymentMethod(f.id, body);
        this.metodos = this.metodos.map((x) => (x.id === u.id ? u : x));
      } else {
        this.metodos = [...this.metodos, await this.api.createPaymentMethod(body)];
      }
      this.metodos.sort((a, b) => a.orden - b.orden || a.id - b.id);
      this.form = null;
      this.showToast('Método guardado.', 'success');
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.saving = false;
    }
  }

  async toggle(m: MetodoPago) {
    try {
      const u = await this.api.updatePaymentMethod(m.id, { activo: !m.activo });
      m.activo = u.activo;
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    }
  }

  async confirmarBorrar() {
    if (!this.borrar) return;
    this.deleting = true;
    try {
      await this.api.deletePaymentMethod(this.borrar.id);
      this.metodos = this.metodos.filter((x) => x.id !== this.borrar!.id);
      this.borrar = null;
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.deleting = false;
    }
  }

  private showToast(message: string, type: 'success' | 'error') {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast = { message, type };
    this.toastTimer = setTimeout(() => (this.toast = null), 4500);
  }
}
