import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export type OrigenMensaje = 'cliente' | 'humano' | 'ia' | 'automatico';

export type ChatResumen = {
  id: number;
  nombre: string;
  nombrePerfil: string | null;
  telefono: string;
  ultimo: {
    texto: string | null;
    tipo: string;
    origen: OrigenMensaje;
    fecha: string;
  };
};

export type MensajeChat = {
  id: number;
  wamid: string;
  origen: OrigenMensaje;
  texto: string | null;
  tipo: string;
  fecha: string;
  enviadoEn: string | null;
  entregadoEn: string | null;
  fallidoEn: string | null;
  errorDetalle: string | null;
};

export type ContactoChat = {
  id: number;
  nombre: string;
  nombrePerfil: string | null;
  telefono: string;
};

export type EventoChat =
  | { tipo: 'mensaje'; chat: ChatResumen; mensaje: MensajeChat }
  | { tipo: 'estado'; contactoId: number; mensaje: MensajeChat };

/** Bandeja de solo lectura (espejo de WhatsApp) servida por kommo-agent. */
export interface ChatPhoneSummary {
  chatId: number;
  nombre: string;
  nombrePerfil: string | null;
  telefono: string;
  /** Primer mensaje que nos escribió (cuándo llegó) */
  llegoEn: string | null;
  primerMensajeTexto: string | null;
  ultimoMensajeClienteEn: string | null;
  ultimoMensajeEn: string | null;
  mensajes: { cliente: number; humano: number; automatico: number; total: number };
  /** Minutos hasta la primera respuesta nuestra (null = aún sin responder) */
  primeraRespuestaMin: number | null;
}

@Injectable({ providedIn: 'root' })
export class ChatsService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private base = `${environment.agentApiUrl}/panel/chats`;

  list(search: string, offset = 0, limit = 40) {
    const params: Record<string, string> = {
      offset: String(offset),
      limit: String(limit),
    };
    if (search.trim()) params['search'] = search.trim();
    return firstValueFrom(this.http.get<ChatResumen[]>(this.base, { params }));
  }

  /** ¿Cuáles de estos teléfonos ya tienen chat? Devuelve { telefono: {id, ultimoFecha} | null } */
  lookup(phones: string[]) {
    return firstValueFrom(
      this.http.get<Record<string, { id: number; ultimoFecha: string } | null>>(
        `${this.base}/lookup`,
        { params: { phones: phones.join(',') } },
      ),
    );
  }

  /** Resumen de WhatsApp de un teléfono: cuándo llegó, último mensaje, conteos, tiempo de primera respuesta. null si no hay chat. */
  async summaryByPhone(phone: string): Promise<ChatPhoneSummary | null> {
    return (
      (await firstValueFrom(
        this.http.get<ChatPhoneSummary | null>(`${this.base}/by-phone`, {
          params: { phone },
        }),
      )) ?? null
    );
  }

  messages(id: number, before?: number, limit = 50) {
    const params: Record<string, string> = { limit: String(limit) };
    if (before) params['before'] = String(before);
    return firstValueFrom(
      this.http.get<{
        contacto: ContactoChat;
        mensajes: MensajeChat[];
        hayMas: boolean;
      }>(`${this.base}/${id}/messages`, { params }),
    );
  }

  /**
   * Tiempo real por Server-Sent Events. Se usa fetch (no EventSource) para poder
   * mandar el header Authorization con la misma sesión. Reconecta solo.
   */
  stream(onEstado: (conectado: boolean) => void): Observable<EventoChat> {
    return new Observable<EventoChat>((sub) => {
      const ctrl = new AbortController();
      let cerrado = false;

      const conectar = async () => {
        let espera = 1000;
        while (!cerrado) {
          try {
            const token = this.auth.getToken();
            const res = await fetch(`${this.base}/stream`, {
              headers: {
                Accept: 'text/event-stream',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              signal: ctrl.signal,
            });
            if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
            onEstado(true);
            espera = 1000;

            const reader = res.body.getReader();
            const dec = new TextDecoder();
            let buf = '';
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              buf += dec.decode(value, { stream: true });
              let i: number;
              while ((i = buf.indexOf('\n\n')) >= 0) {
                const bloque = buf.slice(0, i);
                buf = buf.slice(i + 2);
                const tipo = /^event: (.+)$/m.exec(bloque)?.[1];
                const data = /^data: (.+)$/m.exec(bloque)?.[1];
                if (!data || (tipo !== 'mensaje' && tipo !== 'estado')) continue;
                try {
                  sub.next(JSON.parse(data) as EventoChat);
                } catch {
                  /* bloque incompleto o ajeno */
                }
              }
            }
          } catch {
            if (cerrado) return;
          }
          onEstado(false);
          if (cerrado) return;
          await new Promise((r) => setTimeout(r, espera));
          espera = Math.min(espera * 2, 15000);
        }
      };

      void conectar();
      return () => {
        cerrado = true;
        ctrl.abort();
      };
    });
  }
}
