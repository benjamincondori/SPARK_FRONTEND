import { Component, EventEmitter, inject, OnInit, Output } from '@angular/core';
import { LocationsService } from '../../core/services/locations.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-filters',
  imports: [CommonModule, FormsModule],
  templateUrl: './filters.component.html',
  styleUrl: './filters.component.css',
})
export class FiltersComponent implements OnInit {
  private locationsService = inject(LocationsService);

  @Output() apply = new EventEmitter<any>();
  @Output() toggleZonas = new EventEmitter<boolean>();
  @Output() toggleHeatmap = new EventEmitter<boolean>();

  filtros: any = {
    zona: '',
    compania: '',
    altitud: '',
    cobertura: '',
    velocidad: '',
    bateria: '',
    from: '',
    to: '',
  };

  mostrarZonas = false;
  mostrarHeatmap = false;

  filtrosLista: any = {
    zonas: [],
    companias: [],
    altitudCategorias: [],
    coberturaCategorias: [],
    velocidadCategorias: [],
    bateriaCategorias: [],
    rangoFechas: null,
  };

  isOpen = false;
  modoFecha = 'rango'; // 'rango' | 'discreto'
  years: number[] = [];
  months = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];
  days: number[] = Array.from({ length: 31 }, (_, i) => i + 1);

  ngOnInit(): void {
    this.locationsService.getFilters().subscribe((data: any) => {
      // Convertimos a listas de strings
      this.filtrosLista.zonas = data.zonas?.map((z: any) => z.zona) || [];
      this.filtrosLista.companias =
        data.compania?.map((c: any) => c.compania) || [];
      this.filtrosLista.altitudCategorias =
        data.altitud?.map((a: any) => a.altitud_categoria) || [];
      this.filtrosLista.coberturaCategorias =
        data.cobertura?.map((c: any) => c.cobertura_categoria) || [];
      this.filtrosLista.velocidadCategorias =
        data.velocidad?.map((v: any) => v.velocidad_categoria) || [];
      this.filtrosLista.bateriaCategorias =
        data.bateria?.map((b: any) => b.bateria_categoria) || [];

      // Cargar rangos de fechas para año/mes/día
      const rango = data.rango?.[0];
      if (rango?.min && rango?.max) {
        const minY = new Date(rango.min).getFullYear();
        const maxY = new Date(rango.max).getFullYear();

        this.years = [];
        for (let y = minY; y <= maxY; y++) this.years.push(y);
      }

      if (rango?.min && rango?.max) {
        const minY = new Date(rango.min).getFullYear();
        const maxY = new Date(rango.max).getFullYear();
        this.years = [];
        for (let y = minY; y <= maxY; y++) this.years.push(y);

        // Asegurarse de que los valores iniciales de los inputs de rango
        // estén en el formato YYYY-MM-DDTHH:MM local.
        this.filtros.from = this.formatIsoToDatetimeLocal(rango.min);
        this.filtros.to = this.formatIsoToDatetimeLocal(rango.max);
      } else {
        // Si no hay rango de fechas, asegúrate de que sean cadenas vacías
        this.filtros.from = '';
        this.filtros.to = '';
      }
    });
  }

  submitFilters(): void {
    if (this.modoFecha === 'discreto') {
      this.filtros.from = '';
      this.filtros.to = '';
    }

    if (this.modoFecha === 'rango') {
      this.filtros.year = '';
      this.filtros.month = '';
      this.filtros.day = '';
    }

    this.apply.emit({
      ...this.filtros,
      modoFecha: this.modoFecha,
    });
  }

  onToggleZonasChange(): void {
    this.toggleZonas.emit(this.mostrarZonas);
  }

  toggleOpen() {
    this.isOpen = !this.isOpen;
  }

  onToggleHeatmapChange() {
    this.toggleHeatmap.emit(this.mostrarHeatmap);
  }
  
  // Función auxiliar para convertir la cadena ISO de la DB a YYYY-MM-DDTHH:MM (local)
  private formatIsoToDatetimeLocal(isoString: string): string {
    if (!isoString) return '';

    // 1. Crear un objeto Date a partir de la cadena ISO (maneja la zona horaria 'Z')
    const date = new Date(isoString);

    // 2. Obtener las partes locales de la fecha y hora
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');

    // Formato requerido por <input type="datetime-local">: YYYY-MM-DDTHH:MM
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  }
}
