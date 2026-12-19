import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

// ── Tipos ─────────────────────────────────────────────────────────────────────

/** Cómo se creó el cliente: lo detecta el sistema (MANUAL = en la intranet, BOT = por WhatsApp) */
export type CustomerOrigin = 'MANUAL' | 'BOT';

export type CustomerStatusFilter =
  | 'PROSPECT'
  | 'ACTIVE' // con días a favor (incluye los pausados por cuenta caída)
  | 'IN_REPLACEMENT' // solo filtro: activos con algún perfil pausado
  | 'EXPIRED'
  | 'INACTIVE';

export type CustomerSortBy =
  | 'name'
  | 'lastPurchaseAt'
  | 'lastContactAt'
  | 'createdAt'
  | 'balance';

export type SortOrder = 'asc' | 'desc';

export type CustomerDTO = {
  id: number;
  companyId?: number;
  name: string;
  contact: string;
  origin: CustomerOrigin;
  /** Origen que se elegía a mano antes (Facebook, conocido…). Solo histórico. */
  legacySource?: string | null;
  legacySourceNote?: string | null;
  notes?: string | null;
  whatsappName?: string | null;
  balance?: string | null;
  totalSales?: number;
  customerStatus?: CustomerStatusFilter;
  /** Activo con perfiles pausados esperando reposición */
  inReplacement?: boolean;
  lastPurchaseAt?: string | null;
  /** Última vez que el cliente escribió por WhatsApp (lo marca el bot) */
  lastContactAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type CustomerDetailDTO = CustomerDTO & {
  activeSales: {
    id: number;
    salePrice: string;
    cutoffDate: string;
    platform: { id: number; name: string };
    profile: { profileNo: number };
  }[];
};

export type CustomerListResponse = {
  data: CustomerDTO[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
};

export type CustomerQuery = {
  search?: string;
  status?: CustomerStatusFilter;
  origin?: CustomerOrigin;
  sortBy?: CustomerSortBy;
  sortOrder?: SortOrder;
  page?: number;
  limit?: number;
};

/** Crear a mano: solo nombre y número. El origen lo pone el sistema. */
export type CreateCustomerDto = {
  name: string;
  contact: string;
  notes?: string;
  balance?: string;
};

/** Editar: el nombre de WhatsApp solo se agrega aquí (vacío lo borra). */
export type UpdateCustomerDto = Partial<CreateCustomerDto> & {
  whatsappName?: string;
};

export type CustomerSaleHistoryDTO = {
  id: number;
  salePrice: string;
  saleDate: string;
  daysAssigned: number;
  cutoffDate: string;
  costAtSale: string;
  dailyCost: string;
  status: 'ACTIVE' | 'CANCELED';
  notes: string | null;
  platform: { name: string };
  account: { email: string; status: string | null };
  profile: { profileNo: number };
};

export type CustomerHistoryReport = {
  customer: {
    id: number;
    name: string;
    contact: string;
    origin: CustomerOrigin;
    legacySource: string | null;
    legacySourceNote: string | null;
    notes: string | null;
    whatsappName: string | null;
    balance: string | null;
    lastPurchaseAt: string | null;
  };
  metrics: {
    totalSales: number;
    /** Consumo neto real (comprado − reembolsado) */
    totalSpent: number;
    /** Suma de precios de todas sus ventas */
    totalPurchased: number;
    /** Crédito ya devuelto como saldo por problemas con productos */
    totalRefunded: number;
    /** Crédito de ventas pausadas aún sin pasar a saldo */
    pendingCredit: number;
    netConsumed: number;
    balance: number;
    /** Estimado: comprado + pagos de más que quedaron como saldo */
    estimatedTransferred: number;
    /** Parte de lo comprado que se devolvió (0–1); null si no ha comprado */
    refundRate: number | null;
    refundRateWithPending: number | null;
    totalCost: number;
    margin: number;
    activeSales: number;
    customerStatus: CustomerStatusFilter;
    inReplacement: boolean;
  };
  history: CustomerSaleHistoryDTO[];
};

/** Perfil 360 de un cliente (back: GET /customers/:id/profile). Contrato: back/docs/05-contrato-metricas-clientes.md */
export type CustomerLiveSale = {
  saleId: number;
  platform: string;
  profileNo: number;
  accountEmail: string;
  status: 'ACTIVE' | 'PAUSED' | 'EXPIRED';
  inReplacement: boolean;
  price: number;
  saleDate: string;
  cutoffDate: string;
  /** Pausada: días que se le deben. Activa/vencida: días al corte (negativo = vencida) */
  daysLeft: number;
};

export type CustomerProfile360 = {
  customer: {
    id: number;
    name: string;
    whatsappName: string | null;
    contact: string;
    phone: string;
    phoneKey: string;
    origin: CustomerOrigin;
    legacySource: string | null;
    legacySourceNote: string | null;
    notes: string | null;
    customerSince: string;
    balance: number;
  };
  status: 'PROSPECT' | 'ACTIVE' | 'EXPIRED' | 'INACTIVE';
  /** Activo pero con perfiles pausados esperando reposición */
  inReplacement: boolean;
  metrics: {
    totalSales: number;
    paidSales: number;
    giftSales: number;
    /** Consumo neto real (comprado − reembolsado) */
    totalSpent: number;
    totalPurchased: number;
    totalRefunded: number;
    pendingCredit: number;
    netConsumed: number;
    balance: number;
    estimatedTransferred: number;
    refundRate: number | null;
    refundRateWithPending: number | null;
    totalCost: number;
    margin: number;
    avgTicket: number;
    firstPurchaseAt: string | null;
    lastPurchaseAt: string | null;
    daysSinceLastPurchase: number | null;
    activeSales: number;
    pausedSales: number;
    expiredSales: number;
    closedSales: number;
    platforms: number;
  };
  renewals: {
    count: number;
    rate: number | null;
    windowDays: number;
    estimated: boolean;
  };
  service: {
    transfers: number;
    pausedNow: number;
    possibleReplacements: number;
    incidents: number;
    incidentsPer30Days: number;
  };
  nextExpiry: CustomerLiveSale | null;
  liveSales: CustomerLiveSale[];
  byPlatform: {
    platform: string;
    sales: number;
    spent: number;
    lastAt: string;
    active: number;
  }[];
  recentSales: {
    saleId: number;
    platform: string;
    price: number;
    saleDate: string;
    cutoffDate: string;
    status: string;
  }[];
};

export type CustomerByPhone = {
  id: number;
  name: string;
  contact: string;
  phone: string;
  /** Ids de otros clientes con el mismo teléfono (duplicados por unificar) */
  duplicates: number[];
} | null;

export type ImportResult = {
  ok: boolean;
  created: number;
  updated: number;
  total: number;
  errors: { row: number; name: string; errors: string[] }[];
};

// ── Servicio ──────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class CustomersService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/customers`;

  findAll(query: CustomerQuery = {}): Promise<CustomerListResponse> {
    let params = new HttpParams();
    if (query.search) params = params.set('search', query.search);
    if (query.status) params = params.set('status', query.status);
    if (query.origin) params = params.set('origin', query.origin);
    if (query.sortBy) params = params.set('sortBy', query.sortBy);
    if (query.sortOrder) params = params.set('sortOrder', query.sortOrder);
    if (query.page) params = params.set('page', query.page);
    if (query.limit) params = params.set('limit', query.limit);

    return firstValueFrom(
      this.http.get<CustomerListResponse>(this.base, { params }),
    );
  }

  findOne(id: number): Promise<CustomerDetailDTO> {
    return firstValueFrom(
      this.http.get<CustomerDetailDTO>(`${this.base}/${id}`),
    );
  }

  getHistory(
    id: number,
    saleStatus?: 'ACTIVE' | 'PAUSED' | 'EXPIRED' | 'CLOSED',
  ): Promise<CustomerHistoryReport> {
    let params = new HttpParams();
    if (saleStatus) params = params.set('saleStatus', saleStatus);
    return firstValueFrom(
      this.http.get<CustomerHistoryReport>(`${this.base}/${id}/history`, {
        params,
      }),
    );
  }

  /** Todo lo que el sistema sabe del cliente: métricas, ventas vivas, calidad del servicio. */
  getProfile(id: number): Promise<CustomerProfile360> {
    return firstValueFrom(
      this.http.get<CustomerProfile360>(`${this.base}/${id}/profile`),
    );
  }

  /** Cliente de la intranet que corresponde a un teléfono de WhatsApp (cualquier formato). */
  async findByPhone(phone: string): Promise<CustomerByPhone> {
    const params = new HttpParams().set('phone', phone);
    return (
      (await firstValueFrom(
        this.http.get<CustomerByPhone>(`${this.base}/by-phone`, { params }),
      )) ?? null
    );
  }

  create(dto: CreateCustomerDto): Promise<CustomerDTO> {
    return firstValueFrom(this.http.post<CustomerDTO>(this.base, dto));
  }

  update(id: number, dto: UpdateCustomerDto): Promise<CustomerDTO> {
    return firstValueFrom(
      this.http.patch<CustomerDTO>(`${this.base}/${id}`, dto),
    );
  }

  remove(id: number): Promise<{ ok: boolean; deletedId: number }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; deletedId: number }>(
        `${this.base}/${id}`,
      ),
    );
  }

  downloadTemplate(): Promise<void> {
    return firstValueFrom(
      this.http.get(`${this.base}/import/template`, { responseType: 'blob' }),
    ).then((blob) => this.triggerDownload(blob, 'clientes_plantilla.csv'));
  }

  importCsv(file: File): Promise<ImportResult> {
    const form = new FormData();
    form.append('file', file);
    return firstValueFrom(
      this.http.post<ImportResult>(`${this.base}/import`, form),
    );
  }

  exportCsv(query: CustomerQuery = {}): Promise<void> {
    let params = new HttpParams();
    if (query.search) params = params.set('search', query.search);
    if (query.status) params = params.set('status', query.status);
    if (query.origin) params = params.set('origin', query.origin);

    return firstValueFrom(
      this.http.get(`${this.base}/export`, { params, responseType: 'blob' }),
    ).then((blob) => {
      const date = new Date().toISOString().slice(0, 10);
      this.triggerDownload(blob, `clientes_${date}.csv`);
    });
  }

  private triggerDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  getNextCustomerNumber(): Promise<{
    nextNumber: number;
    suggestedName: string;
  }> {
    return firstValueFrom(
      this.http.get<{ nextNumber: number; suggestedName: string }>(
        `${this.base}/next-number`,
      ),
    );
  }
}
