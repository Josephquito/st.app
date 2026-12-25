import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

/**
 * Proveedor. Ya no hay saldo: el "histórico de compras" se calcula en el back desde las
 * cuentas asignadas (todas, sin importar su estado).
 */
export type SupplierDTO = {
  id: number;
  companyId?: number;
  name: string;
  contact: string;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
  /** Cuentas con estado ACTIVE */
  activeAccounts?: number;
  /** Todas las cuentas asignadas (activas, vencidas, inactivas, eliminadas) */
  totalAccounts?: number;
  /** Fecha (sin hora) de la compra más antigua / más reciente */
  firstPurchaseAt?: string | null;
  lastPurchaseAt?: string | null;
  /** Suma del costo de todas las cuentas asignadas (texto decimal, ej. "1250.00") */
  totalPurchased?: string;
};

/** Lista liviana para los selectores. */
export type SupplierOption = { id: number; name: string; contact: string };

export type SupplierSortBy =
  'name' | 'lastPurchaseAt' | 'activeAccounts' | 'totalPurchased' | 'createdAt';
export type SortOrder = 'asc' | 'desc';

export type SupplierQuery = {
  search?: string;
  sortBy?: SupplierSortBy;
  sortOrder?: SortOrder;
  page?: number;
  limit?: number;
};

export type SupplierPage = {
  data: SupplierDTO[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
};

export type CreateSupplierDto = {
  name: string;
  contact: string;
  notes?: string;
};

export type UpdateSupplierDto = {
  name?: string;
  contact?: string;
  notes?: string;
};

@Injectable({ providedIn: 'root' })
export class SuppliersService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/suppliers`;

  /** Lista paginada (tabla de proveedores) con búsqueda y orden. */
  findAll(query: SupplierQuery = {}): Promise<SupplierPage> {
    let params = new HttpParams();
    if (query.search) params = params.set('search', query.search);
    if (query.sortBy) params = params.set('sortBy', query.sortBy);
    if (query.sortOrder) params = params.set('sortOrder', query.sortOrder);
    if (query.page) params = params.set('page', query.page);
    if (query.limit) params = params.set('limit', query.limit);
    return firstValueFrom(this.http.get<SupplierPage>(this.base, { params }));
  }

  /** Todos los proveedores (id, nombre, contacto) para los selectores de otras pantallas. */
  options(): Promise<SupplierOption[]> {
    return firstValueFrom(
      this.http.get<SupplierOption[]>(`${this.base}/options`),
    );
  }

  findOne(id: number): Promise<SupplierDTO> {
    return firstValueFrom(this.http.get<SupplierDTO>(`${this.base}/${id}`));
  }

  create(dto: CreateSupplierDto): Promise<SupplierDTO> {
    return firstValueFrom(this.http.post<SupplierDTO>(this.base, dto));
  }

  update(id: number, dto: UpdateSupplierDto): Promise<SupplierDTO> {
    return firstValueFrom(
      this.http.patch<SupplierDTO>(`${this.base}/${id}`, dto),
    );
  }

  remove(id: number): Promise<{ ok: boolean; deletedId: number }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; deletedId: number }>(
        `${this.base}/${id}`,
      ),
    );
  }

  accountsBySupplier(id: number): Promise<any[]> {
    return firstValueFrom(this.http.get<any[]>(`${this.base}/${id}/accounts`));
  }
}
