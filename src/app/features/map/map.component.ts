/// <reference types="google.maps" />

import { Component, inject, NgZone, OnInit, ViewChild } from '@angular/core';
import { LocationsService } from '../../core/services/locations.service';
import { ZonesService } from '../../core/services/zones.service';
import { CommonModule } from '@angular/common';
import { FiltersComponent } from '../filters/filters.component';
import { LegendComponent } from '../../shared/legend/legend.component';
import { GoogleMap, MapPolygon } from '@angular/google-maps';
import { debounceTime, Subject } from 'rxjs';

@Component({
  selector: 'app-map',
  imports: [
    CommonModule,
    GoogleMap,
    MapPolygon,
    FiltersComponent,
    LegendComponent,
  ],
  templateUrl: './map.component.html',
  styleUrl: './map.component.css',
})
export class MapComponent implements OnInit {
  private locationsService = inject(LocationsService);
  private zonesService = inject(ZonesService);
  private ngZone = inject(NgZone);
  private viewportChanges$ = new Subject<void>();

  @ViewChild(GoogleMap) map!: GoogleMap;
  google = (window as any).google;

  // ============ OPTIMIZACIÓN ============
  markersNativos: google.maps.Marker[] = [];
  isLoading = false;
  currentZoom = 12;

  // Solo para polígonos en el template
  zones: any = null;
  mostrarZonas = false;

  // Configuración
  zoom = 12;
  center = { lat: -17.7833, lng: -63.1821 };

  zonaColorMap = new Map<string, string>();

  tooltip = {
    visible: false,
    text: '',
    x: 0,
    y: 0,
  };
  tooltipFijo = false;

  mapOptions: google.maps.MapOptions = {
    disableDefaultUI: true,
    fullscreenControl: true,
    streetViewControl: false,
    mapTypeControl: false,
    zoomControl: false,
    rotateControl: false,
    scaleControl: false,
    keyboardShortcuts: false,
    gestureHandling: 'greedy',
    clickableIcons: false,
  };

  lastFilters: any = {};
  totalPuntosMostrados: number = 0;
  lastMousePosition!: () => { x: number; y: number };
  
  isHeatmapEnabled = false;
  heatmapLayer: google.maps.visualization.HeatmapLayer | null = null;


  get nativo(): google.maps.Map {
    return this.map.googleMap!;
  }

  constructor() {
    // Debounce de 500ms para evitar requests mientras se hace pan/zoom
    this.viewportChanges$.pipe(debounceTime(500)).subscribe(() => {
      this.loadViewportData();
    });
  }

  ngAfterViewInit() {
    // Escuchar cambios en el viewport (zoom, pan)
    this.map.googleMap?.addListener('bounds_changed', () => {
      this.viewportChanges$.next();
    });

    // Escuchar cambios de zoom específicamente
    this.map.googleMap?.addListener('zoom_changed', () => {
      this.currentZoom = this.map.googleMap?.getZoom() || 12;
    });

    // Carga inicial
    this.loadViewportData();
    
    let lastMouseX = 0;
    let lastMouseY = 0;

    this.map.googleMap?.getDiv().addEventListener("mousemove", (e: MouseEvent) => {
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    });

    this.lastMousePosition = () => ({ x: lastMouseX, y: lastMouseY });

  }

  ngOnInit() {
    this.loadZones();
  }

  loadZones(): void {
    this.zonesService.getZonesGeoJSON().subscribe((geojson: any) => {
      this.zones = geojson;
      if (geojson?.features) {
        geojson.features.forEach((f: any) => {
          const props = f.properties || {};
          const name = props.name || props.zona || 'Zona';
          const predefinedColor =
            props.color || props.fill || props.strokeColor;
          if (!this.zonaColorMap.has(name)) {
            const finalColor = predefinedColor || this.getRandomColor();
            this.zonaColorMap.set(name, finalColor);
          }
        });
      }
    });
  }

  applyFilters(filters: any) {
    this.lastFilters = filters;
    this.loadViewportData();
  }

  loadViewportData() {
    const bounds = this.map.googleMap?.getBounds();
    if (!bounds) return;

    const ne = bounds.getNorthEast();
    const sw = bounds.getSouthWest();

    const viewport = {
      north: ne.lat(),
      south: sw.lat(),
      east: ne.lng(),
      west: sw.lng(),
    };

    // Ajustar límite según zoom (más lejos = menos puntos)
    const limit = this.calculateOptimalLimit();

    const requestBody = {
      ...this.lastFilters,
      viewport,
      limit,
      heatmap: this.isHeatmapEnabled ? true : false
    };

    this.isLoading = true;

    this.locationsService.getLocations(requestBody).subscribe({
      next: (res) => {
        this.renderMarkersOptimized(res.data);
        // this.isLoading = false;
      },
      error: (err) => {
        console.error('Error cargando datos:', err);
        this.isLoading = false;
      },
    });
  }

  // ============ CLAVE: RENDERIZADO OPTIMIZADO ============
  private renderMarkersOptimized(locations: any[]) {
    // Si heatmap está activo → NO renderizar marcadores
    if (this.isHeatmapEnabled) {
      this.renderWithHeatmap(locations);
      this.isLoading = false;
      return;
    }
    
    // 1. LIMPIAR marcadores anteriores eficientemente
    this.clearMarkers();
    this.totalPuntosMostrados = locations.length;
    
    // 2. Si hay demasiados puntos, usar canvas rendering
    if (locations.length > 5000) {
      this.renderWithCanvas(locations);
      this.ngZone.run(() => {
        this.isLoading = false; 
      });
      return;
    }

    // 3. Para cantidades moderadas, usar marcadores nativos
    // pero renderizarlos en chunks para no bloquear el UI
    this.renderInChunks(locations);
  }

  private clearMarkers() {
    // Limpiar todos los marcadores del mapa
    this.markersNativos.forEach((marker) => marker.setMap(null));
    this.markersNativos = [];
  }

  // Renderizar en bloques de 500 para no bloquear el thread
  private renderInChunks(locations: any[], chunkSize = 500) {
    let index = 0;

    const processChunk = () => {
      const chunk = locations.slice(index, index + chunkSize);

      this.ngZone.run(() => {
        chunk.forEach((p) => {
          const marker = new google.maps.Marker({
            position: { lat: p.latitud, lng: p.longitud },
            map: this.nativo,
            icon: {
              path: google.maps.SymbolPath.CIRCLE,
              scale: this.getScaleByZoom(),
              fillColor: this.colorByCoverage(p.cobertura_categoria),
              fillOpacity: 0.8,
              strokeColor: 'white',
              strokeWeight: 1,
            },
            optimized: true, // IMPORTANTE: optimización de Google Maps
          });
  
          this.markersNativos.push(marker);
        });
      }); // Asegurar que estamos en Angular zone

      index += chunkSize;

      if (index < locations.length) {
        // Usar requestAnimationFrame para no bloquear
        requestAnimationFrame(() => processChunk());
      } else {
        this.ngZone.run(() => {
            this.isLoading = false;
        });
      }
    };

    processChunk();
  }

  // Para MILES de puntos: usar canvas overlay (super rápido)
  private renderWithCanvas(locations: any[]) {
    // Guardar referencia a colorByCoverage
    const getColor = this.colorByCoverage.bind(this);

    // Crear una capa canvas personalizada
    const overlay = new google.maps.OverlayView();

    overlay.onAdd = function () {
      const layer = document.createElement('canvas');
      layer.style.position = 'absolute';
      layer.style.pointerEvents = 'none'; // No interceptar clicks

      const panes = this.getPanes();
      panes?.overlayLayer.appendChild(layer);

      (this as any).canvas = layer;
    };

    overlay.draw = function () {
      const canvas = (this as any).canvas as HTMLCanvasElement;
      const projection = this.getProjection();

      if (!projection) return;

      // Ajustar tamaño del canvas al mapa
      const mapDiv = (this as any).getMap().getDiv();
      canvas.width = mapDiv.offsetWidth;
      canvas.height = mapDiv.offsetHeight;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Limpiar canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Dibujar todos los puntos
      locations.forEach((loc) => {
        const point = projection.fromLatLngToDivPixel(
          new google.maps.LatLng(loc.latitud, loc.longitud)
        );

        if (!point) return;

        // Usar la función capturada
        ctx.fillStyle = getColor(loc.cobertura_categoria);
        ctx.beginPath();
        ctx.arc(point.x, point.y, 5, 0, 2 * Math.PI);
        ctx.fill();

        // Opcional: borde blanco para mejor visibilidad
        ctx.strokeStyle = 'white';
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    };

    overlay.setMap(this.nativo);
  }

  // Ajustar tamaño de marcadores según zoom
  private getScaleByZoom(): number {
    if (this.currentZoom < 10) return 3;
    if (this.currentZoom < 13) return 5;
    if (this.currentZoom < 15) return 7;
    return 9;
  }

  // Calcular límite óptimo según nivel de zoom
  private calculateOptimalLimit(): number {
    if (this.currentZoom < 10) return 1500; // Vista general
    if (this.currentZoom < 13) return 2500; // Vista media
    if (this.currentZoom < 15) return 3000; // Vista cercana
    return 5000; // Vista detallada
  }

  // ============ RESTO DE MÉTODOS SIN CAMBIOS ============

  geoJsonToPaths(feature: any): google.maps.LatLngLiteral[] {
    const coords = feature?.geometry?.coordinates?.[0] || [];
    return coords.map((c: any) => ({ lat: c[1], lng: c[0] }));
  }

  getPolygonOptions(feature: any): google.maps.PolygonOptions {
    const name =
      feature?.properties?.name || feature?.properties?.zona || 'Zona';
    const color = this.zonaColorMap.get(name) || '#2196f3';
    return {
      strokeColor: color,
      strokeOpacity: 0.9,
      strokeWeight: 2,
      fillColor: color,
      fillOpacity: 0.25,
    };
  }

  onToggleZonas(show: boolean): void {
    this.mostrarZonas = show;
    if (!show) {
      this.tooltip.visible = false;
      this.tooltipFijo = false;
    }
  }
  
  onToggleHeatmap(active: boolean) {
    this.isHeatmapEnabled = active;

    // Si apaga Heatmap → limpiar capa y volver a marcadores
    if (!active && this.heatmapLayer) {
        this.heatmapLayer.setMap(null);
        this.heatmapLayer = null;
    } 
    // Activa Heatmap → nueva carga
    this.loadViewportData();
  }

  onPolygonClick(feature: any, event: google.maps.PolyMouseEvent) {
    const name =
      feature?.properties?.name || feature?.properties?.zona || 'Zona';

    // Si ya está fijo → al hacer clic se oculta
    if (this.tooltip.visible && this.tooltipFijo) {
      this.tooltip.visible = false;
      this.tooltipFijo = false;
      return;
    }

    // Obtener la última posición conocida del mouse
    const pos = this.lastMousePosition();

    this.tooltip.text = `Zona: ${name}`;
    this.tooltip.visible = true;
    this.tooltipFijo = true;

    this.tooltip.x = pos.x + 12;
    this.tooltip.y = pos.y + 12;
  }


  onPolygonOut() {
    if (!this.tooltipFijo) {
      this.tooltip.visible = false;
    }
  }

  onMapClick() {
    this.tooltipFijo = false;
    this.tooltip.visible = false;
  }

  colorByCoverage(c: string): string {
    return (
      {
        Alta: '#4CAF50', // Verde
        Media: '#FFC107', // Amarillo
        Baja: '#F44336', // Rojo
      }[c] || '#9E9E9E'
    ); // Gris
  }

  private getRandomColor(): string {
    return (
      '#' +
      Math.floor(Math.random() * 16777215)
        .toString(16)
        .padStart(6, '0')
    );
  }
  
  private renderWithHeatmap(locations: any[]) {
    // Limpia heatmap previo
    if (this.heatmapLayer) {
      this.heatmapLayer.setMap(null);
    }

    const heatmapData = locations.map(loc => ({
      location: new google.maps.LatLng(loc.latitud, loc.longitud),
      weight: this.getHeatmapWeight(loc)
    }));

    this.heatmapLayer = new google.maps.visualization.HeatmapLayer({
      data: heatmapData,
      radius: 25,
      opacity: 0.7
    });

    this.heatmapLayer.setMap(this.nativo);
  }
  
  private getHeatmapWeight(loc: any): number {
    const categoria = String(loc.cobertura_categoria || '');
    
    const pesos: Record<string, number> = {
      Alta: 3,
      Media: 2,
      Baja: 1
    };

    return pesos[categoria] ?? 1;
  }

}
