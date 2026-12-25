import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { StreamingSaleDTO } from './streaming-sales.service';

export type GraveyardAccountDTO = {
  id: number;
  email: string;
  platformId: number;
  platformName: string;
  supplierId: number;
  supplierName: string;
  profilesTotal: number;
  durationDays: number;
  purchaseDate: string;
  cutoffDate: string;
  totalCost: string;
  notes: string | null;
  createdAt: string;
  /** Momento de la baja (última modificación de la cuenta eliminada) */
  deletedAt: string;
  renewals: number;
  sales: number;
  reactivations: number;
};

export type GraveyardDTO = {
  page: number;
  limit: number;
  total: number;
  byPlatform: { platformId: number; name: string; count: number }[];
  items: GraveyardAccountDTO[];
};

export type GraveyardQuery = {
  search?: string;
  platformId?: number | null;
  supplierId?: number | null;
  deletedFrom?: string;
  deletedTo?: string;
  page?: number;
};

export type StreamingAccountStatus =
  'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'DELETED';
export type ProfileStatus = 'AVAILABLE' | 'SOLD' | 'BLOCKED';

export type SupplierDTO = { id: number; name: string; contact: string };
export type PlatformDTO = { id: number; name: string; active: boolean };

export type ProfileLabelDTO = {
  id: number;
  name: string;
  color: string;
};

export type AccountProfileDTO = {
  id: number;
  accountId: number;
  profileNo: number;
  status: ProfileStatus;
  labelId?: number | null;
  label?: ProfileLabelDTO | null;
  sales?: {
    id?: number;
    cutoffDate: string;
    status: 'ACTIVE' | 'PAUSED' | 'EXPIRED';
  }[];
  createdAt?: string;
  updatedAt?: string;
};

export type StreamingAccountDTO = {
  id: number;
  companyId?: number;
  platformId: number;
  supplierId: number;
  email: string;
  password: string;
  profilesTotal: number;
  durationDays: number;
  purchaseDate: string;
  cutoffDate: string;
  totalCost: string;
  notes: string | null;
  status: StreamingAccountStatus;
  createdAt?: string;
  updatedAt?: string;
  platform?: PlatformDTO;
  supplier?: SupplierDTO;
  profiles?: AccountProfileDTO[];
};

// ── Lista paginada (tabla de cuentas) ──
/** Filtro de la cuenta (selección única): activas (no vencidas), vence hoy, 1-3 días, vencidas, inactivas */
export type AccountFilter =
  'ACTIVE' | 'TODAY' | '1_3_DAYS' | 'EXPIRED' | 'INACTIVE';
export type ProfileAlert =
  'AVAILABLE' | 'PAUSED' | 'EXPIRED' | 'TODAY' | '1_3_DAYS';

export type AccountListQuery = {
  search?: string;
  platformId?: number;
  account?: AccountFilter;
  profileAlert?: ProfileAlert;
  labelId?: number;
  page?: number;
  limit?: number;
};

export type AccountPage = {
  data: StreamingAccountDTO[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
};

export type CreateStreamingAccountDto = {
  platformId: number;
  supplierId: number;
  email: string;
  password: string;
  profilesTotal: number;
  /** Meses de calendario (16-feb + 1 mes = 16-mar). Mandar este O `durationDays`, no los dos. */
  periodMonths?: number;
  /** Días exactos (30, 180, 35…). El back calcula la fecha de corte. */
  durationDays?: number;
  purchaseDate: string;
  totalCost: string;
  notes?: string;
};

export type UpdateStreamingAccountDto = {
  platformId?: number;
  supplierId?: number;
  email?: string;
  password?: string;
  purchaseDate?: string;
  /** Meses de calendario O días exactos (solo uno); el corte lo calcula el back */
  periodMonths?: number;
  durationDays?: number;
  notes?: string | null;
};

/** Renovar = una compra más de la misma cuenta. El corte lo calcula el back (corte actual + período). */
export type RenewAccountDto = {
  /** Cuándo se compró (por defecto hoy) */
  purchaseDate?: string;
  /** Meses de calendario O días exactos (solo uno) */
  periodMonths?: number;
  durationDays?: number;
  /** Costo de ESTA renovación */
  totalCost: string;
};

/** Una compra de la cuenta: la inicial o una renovación (trazabilidad) */
export type AccountPurchase = {
  kind: 'INITIAL' | 'RENEWAL';
  /** id de la renovación (null en la compra inicial) */
  id: number | null;
  /** corte que tenía la cuenta antes de esta renovación */
  previousCutoff: string | null;
  /** solo la última renovación se puede corregir o deshacer */
  editable: boolean;
  /** la compra vigente (la que cubre hoy): la que modifica "Editar cuenta" */
  current: boolean;
  purchaseDate: string;
  periodStart: string;
  periodEnd: string;
  durationDays: number;
  totalCost: string;
  supplier: { id: number; name: string } | null;
};

export type ReplaceCredentialsDto = {
  email: string;
  password: string;
  note?: string;
};

export type CorrectCostDto = {
  totalCost: string;
};

// Agrega este tipo junto a los otros DTOs, antes del @Injectable
export type ProfileWithContextDTO = {
  id: number;
  profileNo: number;
  status: ProfileStatus;
  labelId: number | null;
  label: ProfileLabelDTO | null;
  account: {
    id: number;
    email: string;
    password: string;
    cutoffDate: string;
    status: StreamingAccountStatus;
    platform: { id: number; name: string };
    supplier: { id: number; name: string };
  };
  sales: StreamingSaleDTO[];
};
@Injectable({ providedIn: 'root' })
export class StreamingAccountsService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/streaming-accounts`;

  findAll(limit = 1000, platformId?: number): Promise<StreamingAccountDTO[]> {
    const params: Record<string, string> = { limit: limit.toString() };
    if (platformId) params['platformId'] = platformId.toString();
    return firstValueFrom(
      this.http.get<StreamingAccountDTO[]>(this.base, { params }),
    );
  }

  /** Lista paginada con búsqueda, orden y filtros en el servidor (la que usa la tabla de cuentas). */
  /** Cementerio: cuentas eliminadas, con filtros. */
  graveyard(query: GraveyardQuery): Promise<GraveyardDTO> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (
        v !== undefined &&
        v !== null &&
        v !== '' &&
        !(k === 'page' && v === 1)
      ) {
        params = params.set(k, String(v));
      }
    }
    return firstValueFrom(
      this.http.get<GraveyardDTO>(`${this.base}/graveyard`, { params }),
    );
  }

  findPage(query: AccountListQuery): Promise<AccountPage> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        params = params.set(k, String(v));
      }
    }
    return firstValueFrom(
      this.http.get<AccountPage>(`${this.base}/page`, { params }),
    );
  }

  /** Cuentas activas de una plataforma (con perfiles) para elegir destino en reemplazos/transferencias. */
  targets(platformId: number): Promise<StreamingAccountDTO[]> {
    return firstValueFrom(
      this.http.get<StreamingAccountDTO[]>(`${this.base}/targets`, {
        params: { platformId },
      }),
    );
  }

  findOne(id: number): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.get<StreamingAccountDTO>(`${this.base}/${id}`),
    );
  }

  create(dto: CreateStreamingAccountDto): Promise<StreamingAccountDTO> {
    return firstValueFrom(this.http.post<StreamingAccountDTO>(this.base, dto));
  }

  update(
    id: number,
    dto: UpdateStreamingAccountDto,
  ): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.patch<StreamingAccountDTO>(`${this.base}/${id}`, dto),
    );
  }

  delete(id: number): Promise<{ ok: boolean; deletedId: number }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; deletedId: number }>(
        `${this.base}/${id}`,
      ),
    );
  }

  // =========================
  // Perfiles
  // =========================
  addProfile(id: number): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.post<StreamingAccountDTO>(`${this.base}/${id}/add-profile`, {}),
    );
  }

  removeProfile(id: number): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.post<StreamingAccountDTO>(
        `${this.base}/${id}/remove-profile`,
        {},
      ),
    );
  }

  inactivate(id: number): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.post<StreamingAccountDTO>(`${this.base}/${id}/inactivate`, {}),
    );
  }

  reactivate(id: number): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.post<StreamingAccountDTO>(`${this.base}/${id}/reactivate`, {}),
    );
  }

  // =========================
  // Renovación
  // =========================
  /** Compra inicial + renovaciones, de la más reciente a la más antigua */
  purchases(id: number): Promise<AccountPurchase[]> {
    return firstValueFrom(
      this.http.get<AccountPurchase[]>(`${this.base}/${id}/purchases`),
    );
  }

  /** Corrige la última renovación (días, costo o fecha de compra) */
  correctRenewal(
    id: number,
    renewalId: number,
    dto: Partial<RenewAccountDto>,
  ): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.patch<StreamingAccountDTO>(
        `${this.base}/${id}/renewals/${renewalId}`,
        dto,
      ),
    );
  }

  /** Deshace la última renovación */
  undoRenewal(id: number, renewalId: number): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.delete<StreamingAccountDTO>(
        `${this.base}/${id}/renewals/${renewalId}`,
      ),
    );
  }

  renew(id: number, dto: RenewAccountDto): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.post<StreamingAccountDTO>(`${this.base}/${id}/renew`, dto),
    );
  }

  // =========================
  // Corrección de costo
  // =========================
  correctCost(id: number, dto: CorrectCostDto): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.post<StreamingAccountDTO>(
        `${this.base}/${id}/correct-cost`,
        dto,
      ),
    );
  }

  // =========================
  // Reemplazo de credenciales
  // =========================
  replaceCredentials(
    id: number,
    dto: ReplaceCredentialsDto,
  ): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.post<StreamingAccountDTO>(
        `${this.base}/${id}/replace/credentials`,
        dto,
      ),
    );
  }

  emptyAll(id: number): Promise<{ ok: boolean; emptied: number }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; emptied: number }>(
        `${this.base}/${id}/empty-all`,
        {},
      ),
    );
  }

  assignLabel(
    profileId: number,
    labelId: number | null,
  ): Promise<{
    id: number;
    profileNo: number;
    status: string;
    labelId: number | null;
    label: ProfileLabelDTO | null;
  }> {
    return firstValueFrom(
      this.http.patch<any>(`${this.base}/profiles/${profileId}/label`, {
        labelId,
      }),
    );
  }

  findAllProfiles(): Promise<ProfileWithContextDTO[]> {
    return firstValueFrom(
      this.http.get<ProfileWithContextDTO[]>(`${this.base}/profiles/all`),
    );
  }

  transferProfile(
    profileId: number,
    targetAccountId: number,
  ): Promise<StreamingAccountDTO> {
    return firstValueFrom(
      this.http.post<StreamingAccountDTO>(
        `${this.base}/profiles/${profileId}/transfer`,
        { targetAccountId },
      ),
    );
  }
}
