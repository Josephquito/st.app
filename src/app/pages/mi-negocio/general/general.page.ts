import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import {
  AgentPanelService,
  CategoriaConocimiento,
  Conocimiento,
  Regla,
  TipoRegla,
} from '../../../services/agent-panel.service';
import { parseApiError } from '../../../utils/error.utils';
import { ConfirmActionModal } from '../../../modales/confirmacion/confirm-action/confirm-action.modal';

export const MODELOS = [
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 — rápido y económico' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 — equilibrado' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 — el más capaz' },
];

const TIPOS: { tipo: TipoRegla; titulo: string; ayuda: string }[] = [
  { tipo: 'puede', titulo: 'Lo que SÍ puede hacer', ayuda: 'Ej: informar precios y horarios.' },
  { tipo: 'no_puede', titulo: 'Lo que NO puede hacer', ayuda: 'Ej: dar descuentos, prometer fechas.' },
  { tipo: 'escalar', titulo: 'Cuándo pasar a una persona', ayuda: 'Ej: reclamos, pagos, cliente molesto.' },
];

const CATEGORIAS: { id: CategoriaConocimiento; label: string }[] = [
  { id: 'horario', label: 'Horario' },
  { id: 'politica', label: 'Política' },
  { id: 'plataforma', label: 'Plataforma' },
  { id: 'general', label: 'General' },
];

@Component({
  selector: 'app-mi-negocio-general-page',
  standalone: true,
  imports: [CommonModule, FormsModule, ConfirmActionModal],
  templateUrl: './general.page.html',
})
export class MiNegocioGeneralPage implements OnInit {
  private api = inject(AgentPanelService);

  readonly modelos = MODELOS;
  readonly tipos = TIPOS;
  readonly categorias = CATEGORIAS;

  loading = false;
  error = '';

  // config clave/valor
  cfg: Record<string, string> = {
    nombre_negocio: '',
    personalidad: '',
    saludo: '',
    mensaje_escalado: '',
    modelo: 'claude-sonnet-5-5',
    max_tokens: '500',
  };
  savingNegocio = false;
  savingIA = false;

  // reglas
  reglas: Regla[] = [];
  nuevaRegla: Record<TipoRegla, string> = { puede: '', no_puede: '', escalar: '' };

  // información del negocio
  info: Conocimiento[] = [];
  formInfo: { id?: number; categoria: CategoriaConocimiento; titulo: string; contenido: string } | null = null;
  savingInfo = false;
  borrarInfo: Conocimiento | null = null;
  deletingInfo = false;

  toast: { message: string; type: 'success' | 'error' } | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit() {
    this.load();
  }

  reglasDe(tipo: TipoRegla) {
    return this.reglas.filter((r) => r.tipo === tipo);
  }

  async load() {
    this.loading = true;
    this.error = '';
    try {
      const [config, reglas, info] = await Promise.all([
        this.api.listConfig(),
        this.api.listRules(),
        this.api.listKnowledge(),
      ]);
      for (const c of config) this.cfg[c.clave] = c.valor;
      this.reglas = reglas;
      this.info = info;
    } catch (e: any) {
      this.error = parseApiError(e);
    } finally {
      this.loading = false;
    }
  }

  // ── Negocio y tono / IA ──
  private async saveKeys(keys: string[]) {
    // Solo envía las claves con valor (una vacía se borra del contexto del prompt)
    for (const k of keys) {
      // type=number deja un número en el modelo: normalizar a texto
      const valor = String(this.cfg[k] ?? '').trim();
      if (valor !== '') await this.api.saveConfig(k, valor);
    }
  }

  async guardarNegocio() {
    this.savingNegocio = true;
    try {
      await this.saveKeys(['nombre_negocio', 'personalidad', 'saludo', 'mensaje_escalado']);
      this.showToast('Datos del negocio guardados.', 'success');
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.savingNegocio = false;
    }
  }

  async guardarIA() {
    this.savingIA = true;
    try {
      await this.saveKeys(['modelo', 'max_tokens']);
      this.showToast('Configuración de IA guardada.', 'success');
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.savingIA = false;
    }
  }

  // ── Reglas ──
  async agregarRegla(tipo: TipoRegla) {
    const descripcion = this.nuevaRegla[tipo].trim();
    if (!descripcion) return;
    try {
      const r = await this.api.createRule({ tipo, descripcion });
      this.reglas = [...this.reglas, r];
      this.nuevaRegla[tipo] = '';
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    }
  }

  async toggleRegla(r: Regla) {
    try {
      const u = await this.api.updateRule(r.id, { activo: !r.activo });
      r.activo = u.activo;
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    }
  }

  async borrarRegla(r: Regla) {
    try {
      await this.api.deleteRule(r.id);
      this.reglas = this.reglas.filter((x) => x.id !== r.id);
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    }
  }

  // ── Información del negocio ──
  nuevaInfo() {
    this.formInfo = { categoria: 'horario', titulo: '', contenido: '' };
  }

  editarInfo(i: Conocimiento) {
    this.formInfo = {
      id: i.id,
      categoria: i.categoria,
      titulo: i.titulo,
      contenido: i.contenido,
    };
  }

  async guardarInfo() {
    const f = this.formInfo;
    if (!f || !f.titulo.trim() || !f.contenido.trim()) return;
    this.savingInfo = true;
    try {
      const body = { categoria: f.categoria, titulo: f.titulo.trim(), contenido: f.contenido.trim() };
      if (f.id) {
        const u = await this.api.updateKnowledge(f.id, body);
        this.info = this.info.map((x) => (x.id === u.id ? u : x));
      } else {
        this.info = [...this.info, await this.api.createKnowledge(body)];
      }
      this.formInfo = null;
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.savingInfo = false;
    }
  }

  async toggleInfo(i: Conocimiento) {
    try {
      const u = await this.api.updateKnowledge(i.id, { activo: !i.activo });
      i.activo = u.activo;
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    }
  }

  async confirmarBorrarInfo() {
    if (!this.borrarInfo) return;
    this.deletingInfo = true;
    try {
      await this.api.deleteKnowledge(this.borrarInfo.id);
      this.info = this.info.filter((x) => x.id !== this.borrarInfo!.id);
      this.borrarInfo = null;
    } catch (e: any) {
      this.showToast(parseApiError(e), 'error');
    } finally {
      this.deletingInfo = false;
    }
  }

  categoriaLabel(id: CategoriaConocimiento) {
    return this.categorias.find((c) => c.id === id)?.label ?? id;
  }

  private showToast(message: string, type: 'success' | 'error') {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast = { message, type };
    this.toastTimer = setTimeout(() => (this.toast = null), 4500);
  }
}
