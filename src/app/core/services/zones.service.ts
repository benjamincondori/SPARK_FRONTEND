import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class ZonesService {

  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/zones`;

  getZonesGeoJSON() {
    return this.http.get(this.api);
  }
}
