import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { tap } from 'rxjs';

export interface LocationsResponse {
  total: number;
  data: any[];
}

@Injectable({
  providedIn: 'root'
})
export class LocationsService {

  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/locations`;

  getFilters() {
    return this.http.get(`${this.api}/filters`);
  }

  getLocations(filters: any) {
    console.log('Enviando filtros:', filters);
    
    return this.http.post<LocationsResponse>(this.api, filters).pipe(
      tap(response => console.log('Respuesta del servidor:', response))
    );
  }
}
