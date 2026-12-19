import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import {
  AgentPanelService,
  PrecioProducto,
  Producto,
} from '../../../services/agent-panel.service';
import { parseApiError } from '../../../utils/error.utils';
import { ConfirmActionModal } from '../../../modales/confirmacion/confirm-action/confirm-action.modal';

type FormProducto = {
  id?: number;
  nombre: string;
  palabras: string; // separadas por coma
  descripcion: string;
  moneda: string;
  usaReglasGenerales: boolean;
  reglasParticulares: string;
  precios: { meses: number; precio: number }[];
};

@Component({
  selector: 'app-mi-negocio-catalogo-page',
  standalone: true,
  imports: [CommonModule, FormsModule, ConfirmActionModal],
  templateUrl: './catalogo.page.html',
})
export class MiNegocioCatalogoPage implements OnInit {
  private api = inject(AgentPanelService);

  loading = false;
  error = '';
  productos: Producto[] = [];

  form: FormProducto | null = null;
  nuevoChip: { meses: number | null; precio: number | null } = {
    meses: null,
    precio: null,
  };
  chipError = '';
  saving = false;
  borrar: Producto | null = null;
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
      this.productos = await this.api.listProducts();
    } catch (e: any) {
      this.error = parseApiError(e);
    } finally {
      this.loading = false;
    }
  }

  // ── Formato de chips / vista previa (igual al mensaje que recibe el cliente) ──
  etiqueta(p: PrecioProducto): string {
    return `${p.meses} ${p.meses === 1 ? 'mes' : 'meses'} > $${Number(p.precio).toFixed(2)}`;
  }

  ordenados(precios: PrecioProducto[]): PrecioProducto[] {
    return [...precios].sort((a, b) => b.meses - a.meses);
  }

  get vistaPrevia(): string {
    const f = this.form;
    if (!f || !f.nombre.trim()) return '';
    return [`*${f.nombre.trim().toUpperCase()}*`, ...this.ordenados(f.precios).map((p) => this.etiqueta(p))].join('\n');
  }

  // ── Formulario ──
  nuevo() {
    this.form = {
      nombre: '',
      palabras: '',
      descripcion: '',
      moneda: 'USD',
      usaReglasGenerales: true,
      reglasParticulares: '',
      precios: [],
    };
    this.resetChip();
  }

  editar(p: Producto) {
    this.form = {
      id: p.id,
      nombre: p.nombre,
      palabras: p.palabrasClave.join(', '),
      descripcion: p.descripcion ?? '',
      moneda: p.moneda,
      usaReglasGenerales: p.usaReglasGenerales,
      reglasParticulares: p.reglasParticulares ?? '',
      precios: p.precios.map((x) => ({ meses: x.meses, precio: Number(x.precio) })),
    };
    this.resetChip();
  }

  private resetChip() {
    this.nuevoChip = { meses: null, precio: null };
    this.chipError = '';
  }

  agregarChip() {
    const f = this.form;
    if (!f) return;
    const { meses, precio } = this.nuevoChip;
    this.chipError = '';
    if (!meses || !Number.isInteger(meses) || meses < 1) {
      this.chipError = 'Los meses deben ser un número entero (1, 3, 6, 12…).';
      return;
    }
    if (precio === null || precio < 0) {
      this.chipError = 'Pon el precio.';
      return;
    }
    if (f.precios.some((x) => x.meses === meses)) {
      this.chipError = `Ya hay un precio de ${meses} ${meses === 1 ? 'mes' : 'meses'}.`;
      return;
    }
    f.precios = [...f.precios, { meses, precio }];
    this.resetChip();
  }

  quitarChip(meses: number) {
    if (this.form) this.form.precios = this.form.precios.filter((x) => x.meses !== meses);
  }

  get formValido(): boolean {
    return !!this.form && !!this.form.nombre.trim();
  }

  async guardar() {
    const f = this.form;
    if (!f || !this.formValido) return;
    this.saving = true;
    try {
      const body = {
        nombre: f.nombre.trim(),
        palabrasClave: f.palabras.split(',').map((x) => x.trim()).filter(Boolean),
        descripcion: f.descripcion.trim() || null,
        moneda: f.moneda.trim() || 'USD',
        usaReglasGenerales: f.usaReglasGenerales,
        reglasParticulares: f.reglasParticulares.trim() || null,
        precios: f.precios,
      };
      if (f.id) {
        const u = await this.api.updateProduct(f.id, body);
        this.productos = this.productos.map((x) => (x.id === u.id ? u : x));
      } else {
        this.productos = [...this.productos, await this.api.createProduct(body)];
      }
      this.productos.sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));
      this.form = null;
      this.showToast('Producto guardado.', 'success');
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.saving = false;
    }
  }

  async toggle(p: Producto) {
    try {
      const u = await this.api.updateProduct(p.id, { activo: !p.activo });
      p.activo = u.activo;
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    }
  }

  async confirmarBorrar() {
    if (!this.borrar) return;
    this.deleting = true;
    try {
      await this.api.deleteProduct(this.borrar.id);
      this.productos = this.productos.filter((x) => x.id !== this.borrar!.id);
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
