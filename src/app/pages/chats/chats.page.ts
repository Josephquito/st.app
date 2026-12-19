import {
  AfterViewChecked,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';

import {
  ChatResumen,
  ChatsService,
  ContactoChat,
  EventoChat,
  MensajeChat,
  OrigenMensaje,
} from '../../services/chats.service';
import { CustomerDTO, CustomersService } from '../../services/customers.service';
import { parseApiError } from '../../utils/error.utils';

type Burbuja =
  | { tipo: 'dia'; etiqueta: string }
  | { tipo: 'mensaje'; m: MensajeChat };

@Component({
  selector: 'app-chats-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chats.page.html',
  styleUrls: ['./chats.page.css'],
})
export class ChatsPage implements OnInit, OnDestroy, AfterViewChecked {
  private api = inject(ChatsService);
  private customersApi = inject(CustomersService);

  @ViewChild('scroller') scroller?: ElementRef<HTMLElement>;

  // lista
  chats: ChatResumen[] = [];
  busqueda = '';
  loadingList = false;
  errorList = '';
  hayMasChats = false;
  private debounce: ReturnType<typeof setTimeout> | null = null;
  private readonly PAGINA = 40;

  // búsqueda de clientes de la intranet
  resultados: { cliente: CustomerDTO; chatId: number | null }[] = [];
  buscando = false;
  errorBusqueda = '';
  /** Cliente de la intranet elegido que todavía no tiene chat */
  sinChat: CustomerDTO | null = null;
  /** Cliente de la intranet asociado al chat abierto (si se abrió desde el buscador) */
  clienteIntranet: CustomerDTO | null = null;

  // chat abierto
  selectedId: number | null = null;
  contacto: ContactoChat | null = null;
  mensajes: MensajeChat[] = [];
  burbujas: Burbuja[] = [];
  loadingChat = false;
  errorChat = '';
  hayMasMensajes = false;
  loadingMas = false;
  private pegarAbajo = false;

  conectado = false;
  private sub?: Subscription;

  ngOnInit() {
    this.cargarLista(true);
    this.sub = this.api
      .stream((c) => (this.conectado = c))
      .subscribe((e) => this.onEvento(e));
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
    if (this.debounce) clearTimeout(this.debounce);
  }

  ngAfterViewChecked() {
    if (this.pegarAbajo && this.scroller) {
      const el = this.scroller.nativeElement;
      el.scrollTop = el.scrollHeight;
      this.pegarAbajo = false;
    }
  }

  // ── Lista ──────────────────────────────────────────────────────────────────

  async cargarLista(reset: boolean) {
    this.loadingList = true;
    this.errorList = '';
    try {
      const offset = reset ? 0 : this.chats.length;
      const pagina = await this.api.list('', offset, this.PAGINA);
      this.chats = reset ? pagina : [...this.chats, ...pagina];
      this.hayMasChats = pagina.length === this.PAGINA;
    } catch (e: any) {
      this.errorList = parseApiError(e);
    } finally {
      this.loadingList = false;
    }
  }

  onBuscar() {
    if (this.debounce) clearTimeout(this.debounce);
    if (!this.busqueda.trim()) {
      this.resultados = [];
      this.errorBusqueda = '';
      this.buscando = false;
      return;
    }
    this.buscando = true;
    this.debounce = setTimeout(() => this.buscarClientes(), 300);
  }

  private async buscarClientes() {
    const q = this.busqueda.trim();
    this.errorBusqueda = '';
    try {
      const r = await this.customersApi.findAll({ search: q, limit: 15 });
      const mapa = await this.api.lookup(r.data.map((c) => c.contact).filter(Boolean));
      if (q !== this.busqueda.trim()) return; // llegó tarde
      this.resultados = r.data.map((cliente) => ({
        cliente,
        chatId: mapa[cliente.contact]?.id ?? null,
      }));
    } catch (e: any) {
      this.errorBusqueda = parseApiError(e);
    } finally {
      if (q === this.busqueda.trim()) this.buscando = false;
    }
  }

  limpiarBusqueda() {
    this.busqueda = '';
    this.onBuscar();
  }

  elegirCliente(r: { cliente: CustomerDTO; chatId: number | null }) {
    if (r.chatId) {
      this.sinChat = null;
      this.abrir(
        { id: r.chatId, nombre: r.cliente.name, nombrePerfil: null, telefono: r.cliente.contact } as ChatResumen,
        r.cliente,
      );
    } else {
      this.selectedId = null;
      this.contacto = null;
      this.clienteIntranet = r.cliente;
      this.sinChat = r.cliente;
    }
  }

  titulo(c: { nombre: string; nombrePerfil: string | null }) {
    return c.nombrePerfil?.trim() || c.nombre;
  }

  vistaPrevia(c: ChatResumen): string {
    const u = c.ultimo;
    const texto = u.texto?.trim() ? u.texto.replace(/\s+/g, ' ') : `[${u.tipo}]`;
    const quien = u.origen === 'cliente' ? '' : 'Tú: ';
    return quien + texto;
  }

  // ── Chat abierto ───────────────────────────────────────────────────────────

  async abrir(c: ChatResumen, cliente: CustomerDTO | null = null) {
    this.sinChat = null;
    this.clienteIntranet = cliente;
    this.selectedId = c.id;
    this.contacto = {
      id: c.id,
      nombre: c.nombre,
      nombrePerfil: c.nombrePerfil,
      telefono: c.telefono,
    };
    this.mensajes = [];
    this.burbujas = [];
    this.errorChat = '';
    this.loadingChat = true;
    try {
      const r = await this.api.messages(c.id);
      if (this.selectedId !== c.id) return;
      this.contacto = r.contacto;
      this.mensajes = r.mensajes;
      this.hayMasMensajes = r.hayMas;
      this.reconstruir();
      this.pegarAbajo = true;
    } catch (e: any) {
      this.errorChat = parseApiError(e);
    } finally {
      this.loadingChat = false;
    }
  }

  cerrar() {
    this.sinChat = null;
    this.selectedId = null;
    this.contacto = null;
  }

  async cargarAnteriores() {
    if (!this.selectedId || this.mensajes.length === 0 || this.loadingMas) return;
    this.loadingMas = true;
    const el = this.scroller?.nativeElement;
    const alturaAntes = el?.scrollHeight ?? 0;
    try {
      const r = await this.api.messages(this.selectedId, this.mensajes[0].id);
      this.mensajes = [...r.mensajes, ...this.mensajes];
      this.hayMasMensajes = r.hayMas;
      this.reconstruir();
      // mantener la posición de lectura
      setTimeout(() => {
        if (el) el.scrollTop = el.scrollHeight - alturaAntes;
      });
    } catch (e: any) {
      this.errorChat = parseApiError(e);
    } finally {
      this.loadingMas = false;
    }
  }

  private reconstruir() {
    const out: Burbuja[] = [];
    let diaPrevio = '';
    for (const m of this.mensajes) {
      const dia = new Date(m.fecha).toDateString();
      if (dia !== diaPrevio) {
        out.push({ tipo: 'dia', etiqueta: this.etiquetaDia(new Date(m.fecha)) });
        diaPrevio = dia;
      }
      out.push({ tipo: 'mensaje', m });
    }
    this.burbujas = out;
  }

  private etiquetaDia(d: Date): string {
    const hoy = new Date();
    const ayer = new Date();
    ayer.setDate(hoy.getDate() - 1);
    if (d.toDateString() === hoy.toDateString()) return 'Hoy';
    if (d.toDateString() === ayer.toDateString()) return 'Ayer';
    return d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  // ── Tiempo real ────────────────────────────────────────────────────────────

  private onEvento(e: EventoChat) {
    if (e.tipo === 'mensaje') {
      this.actualizarLista(e.chat);
      if (e.chat.id === this.selectedId) {
        const el = this.scroller?.nativeElement;
        const abajo = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        const i = this.mensajes.findIndex((x) => x.wamid === e.mensaje.wamid);
        if (i >= 0) this.mensajes[i] = e.mensaje;
        else this.mensajes = [...this.mensajes, e.mensaje];
        this.reconstruir();
        if (abajo) this.pegarAbajo = true;
      }
    } else if (e.contactoId === this.selectedId) {
      const i = this.mensajes.findIndex((x) => x.wamid === e.mensaje.wamid);
      if (i >= 0) {
        this.mensajes[i] = e.mensaje;
        this.reconstruir();
      }
    }
  }

  private actualizarLista(chat: ChatResumen) {
    const i = this.chats.findIndex((c) => c.id === chat.id);
    if (i >= 0) this.chats.splice(i, 1);
    this.chats = [chat, ...this.chats];
  }

  // ── Presentación ───────────────────────────────────────────────────────────

  hora(f: string): string {
    return new Date(f).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  }

  horaLista(f: string): string {
    const d = new Date(f);
    const hoy = new Date();
    if (d.toDateString() === hoy.toDateString()) return this.hora(f);
    const ayer = new Date();
    ayer.setDate(hoy.getDate() - 1);
    if (d.toDateString() === ayer.toDateString()) return 'Ayer';
    return d.toLocaleDateString('es', { day: '2-digit', month: '2-digit' });
  }

  etiquetaOrigen(o: OrigenMensaje): string {
    return { cliente: '', humano: 'Tú', ia: 'IA', automatico: 'Automático' }[o];
  }

  estado(m: MensajeChat): 'fallido' | 'entregado' | 'enviado' | '' {
    if (m.origen === 'cliente') return '';
    if (m.fallidoEn) return 'fallido';
    if (m.entregadoEn) return 'entregado';
    return 'enviado';
  }

  iniciales(c: { nombre: string; nombrePerfil: string | null }): string {
    const t = this.titulo(c).replace(/[^\p{L}\p{N}\s]/gu, '').trim();
    return (t[0] ?? '#').toUpperCase();
  }

  trackBurbuja(_: number, b: Burbuja) {
    return b.tipo === 'dia' ? 'd' + b.etiqueta : 'm' + b.m.id;
  }
}
