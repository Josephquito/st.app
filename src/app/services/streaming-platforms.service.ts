import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { CompanyContextService } from './company-context.service';

export type StreamingPlatformDTO = {
  id: number;
  companyId?: number;
  name: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
  _count?: { accounts: number; streamingSales: number };
};

export type CreateStreamingPlatformDto = {
  name: string;
  active?: boolean;
};

export type UpdateStreamingPlatformDto = {
  name?: string;
  active?: boolean;
};

@Injectable({ providedIn: 'root' })
export class StreamingPlatformsService {
  private http = inject(HttpClient);
  private company = inject(CompanyContextService);
  private base = `${environment.apiUrl}/streaming-platforms`;

  // Memoria corta de la lista: cambiar de pestaña de plataforma o pasar de una pantalla a
  // otra no vuelve a pedirla. Se invalida al crear/editar/eliminar y vence a los 60 s.
  private static readonly TTL_MS = 60_000;
  private cache: {
    at: number;
    companyId: number | null;
    data: StreamingPlatformDTO[];
  } | null = null;
  private inflight: {
    companyId: number | null;
    req: Promise<StreamingPlatformDTO[]>;
  } | null = null;

  /** `force = true` ignora la memoria y pide la lista fresca. */
  findAll(force = false): Promise<StreamingPlatformDTO[]> {
    // La lista es POR EMPRESA: nunca se reutiliza la de otra empresa
    const companyId = this.company.companyId();
    const c = this.cache;
    if (
      !force &&
      c &&
      c.companyId === companyId &&
      Date.now() - c.at < StreamingPlatformsService.TTL_MS
    ) {
      return Promise.resolve(c.data.map((p) => ({ ...p })));
    }
    if (!force && this.inflight?.companyId === companyId)
      return this.inflight.req;
    const req = firstValueFrom(this.http.get<StreamingPlatformDTO[]>(this.base))
      .then((data) => {
        this.cache = { at: Date.now(), companyId, data };
        return data.map((p) => ({ ...p }));
      })
      .finally(() => {
        if (this.inflight?.req === req) this.inflight = null;
      });
    this.inflight = { companyId, req };
    return req;
  }

  /** Olvida la lista guardada (se llama sola tras cualquier cambio). */
  invalidate() {
    this.cache = null;
  }

  findOne(id: number): Promise<StreamingPlatformDTO> {
    return firstValueFrom(
      this.http.get<StreamingPlatformDTO>(`${this.base}/${id}`),
    );
  }

  create(dto: CreateStreamingPlatformDto): Promise<StreamingPlatformDTO> {
    return firstValueFrom(
      this.http.post<StreamingPlatformDTO>(this.base, dto),
    ).finally(() => this.invalidate());
  }

  update(
    id: number,
    dto: UpdateStreamingPlatformDto,
  ): Promise<StreamingPlatformDTO> {
    return firstValueFrom(
      this.http.patch<StreamingPlatformDTO>(`${this.base}/${id}`, dto),
    ).finally(() => this.invalidate());
  }

  remove(id: number): Promise<{ ok: boolean; deletedId: number }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; deletedId: number }>(
        `${this.base}/${id}`,
      ),
    ).finally(() => this.invalidate());
  }
}
