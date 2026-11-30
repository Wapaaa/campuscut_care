import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Booth, LatLng, ServiceMode, ServiceZone } from '../types';

interface GeoMapProps {
  booths: Booth[];
  zones: ServiceZone[];
  serviceMode?: ServiceMode;
  customerPin?: LatLng;
  nearestBooth?: Booth | null;
  selectedBoothId?: number;
  distanceKm?: number;
  interactive?: boolean;
  onPinChange?: (coords: LatLng) => void;
  onBoothSelect?: (boothId: number) => void;
  heightClass?: string;
}

function createBoothIcon(isHighlighted: boolean): L.DivIcon {
  const ringClass = isHighlighted
    ? 'border-emerald-300 bg-emerald-500 text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.75)]'
    : 'border-sky-300 bg-sky-500 text-slate-950 shadow-[0_0_12px_rgba(56,189,248,0.5)]';

  return L.divIcon({
    className: 'booth-marker-wrapper',
    html: `<div class="flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 ${ringClass}">
      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>
      </svg>
    </div>`,
    iconSize: [36, 36],
    iconAnchor: [0, 0]
  });
}

function createKosIcon(insideZone: boolean): L.DivIcon {
  const colorClasses = insideZone
    ? 'border-amber-200 bg-amber-400 text-slate-950 shadow-[0_0_22px_rgba(251,191,36,0.8)]'
    : 'border-rose-200 bg-rose-500 text-white shadow-[0_0_22px_rgba(244,63,94,0.8)]';

  return L.divIcon({
    className: 'kos-marker-wrapper',
    html: `<div class="flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 ${colorClasses}">
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>
      </svg>
    </div>`,
    iconSize: [40, 40],
    iconAnchor: [0, 0]
  });
}

function buildBoothPopupNode(booth: Booth, isHighlighted: boolean): HTMLElement {
  const container = document.createElement('div');
  container.className = 'min-w-[200px] space-y-1 text-xs';

  const badge = document.createElement('span');
  badge.className = isHighlighted
    ? 'inline-block rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300'
    : 'inline-block rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-300';
  badge.textContent = isHighlighted ? 'Booth Terpilih / Terdekat' : booth.area_tag;

  const title = document.createElement('p');
  title.className = 'font-bold text-slate-100 text-sm leading-snug';
  title.textContent = booth.name;

  const address = document.createElement('p');
  address.className = 'text-slate-300';
  address.textContent = booth.address;

  const hours = document.createElement('p');
  hours.className = 'text-emerald-300 font-medium';
  hours.textContent = `Jam Operasional: ${booth.open_hours}`;

  const coords = document.createElement('p');
  coords.className = 'text-[11px] text-slate-400 font-mono';
  coords.textContent = `${booth.latitude.toFixed(4)}, ${booth.longitude.toFixed(4)}`;

  container.append(badge, title, address, hours, coords);
  return container;
}

function buildKosPopupNode(pin: LatLng, distanceKm?: number, boothName?: string): HTMLElement {
  const container = document.createElement('div');
  container.className = 'min-w-[190px] space-y-1 text-xs';

  const title = document.createElement('p');
  title.className = 'font-bold text-amber-300 text-sm';
  title.textContent = 'Lokasi Kos Pelanggan';

  const hint = document.createElement('p');
  hint.className = 'text-slate-300';
  hint.textContent = 'Geser pin atau klik peta untuk memindahkan titik jemput/antar.';

  const coords = document.createElement('p');
  coords.className = 'text-[11px] text-slate-400 font-mono';
  coords.textContent = `${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`;

  container.append(title, hint, coords);

  if (typeof distanceKm === 'number' && boothName) {
    const routeInfo = document.createElement('p');
    routeInfo.className = 'pt-1 font-semibold text-emerald-300';
    routeInfo.textContent = `Jarak ke ${boothName}: ${distanceKm.toFixed(2)} km`;
    container.append(routeInfo);
  }

  return container;
}

export function GeoMap({
  booths,
  zones,
  serviceMode = 'HOME_SERVICE',
  customerPin,
  nearestBooth,
  selectedBoothId,
  distanceKm,
  interactive = false,
  onPinChange,
  onBoothSelect,
  heightClass = 'h-[400px] sm:h-[460px]'
}: GeoMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);

  const onPinChangeRef = useRef(onPinChange);
  const onBoothSelectRef = useRef(onBoothSelect);
  onPinChangeRef.current = onPinChange;
  onBoothSelectRef.current = onBoothSelect;

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [-2.108, 106.109],
      zoom: 12,
      zoomControl: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    layersRef.current = layerGroup;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
    });
    resizeObserver.observe(mapContainerRef.current);

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize({ pan: false });
    }, 150);

    return () => {
      resizeObserver.disconnect();
      window.clearTimeout(resizeTimer);
      map.remove();
      mapInstanceRef.current = null;
      layersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const handleMapClick = (event: L.LeafletMouseEvent) => {
      if (!interactive || serviceMode !== 'HOME_SERVICE') return;
      onPinChangeRef.current?.({
        lat: Number(event.latlng.lat.toFixed(6)),
        lng: Number(event.latlng.lng.toFixed(6))
      });
    };

    map.on('click', handleMapClick);
    return () => {
      map.off('click', handleMapClick);
    };
  }, [interactive, serviceMode]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = layersRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    // 1. Render Service Zone Polygons
    zones.forEach((zone) => {
      if (zone.coordinates.length < 3) return;
      const polygon = L.polygon(zone.coordinates, {
        color: '#10b981',
        weight: 1.5,
        dashArray: '6, 6',
        fillColor: '#10b981',
        fillOpacity: 0.08
      });

      const tooltipNode = document.createElement('div');
      tooltipNode.className = 'text-xs font-medium';
      tooltipNode.textContent = zone.area_label
        ? `${zone.zone_name} (${zone.area_label})`
        : zone.zone_name;
      polygon.bindTooltip(tooltipNode, { sticky: true });
      polygon.addTo(layerGroup);
    });

    // 2. Render Active Booth Markers
    const highlightedId =
      serviceMode === 'HOME_SERVICE' ? nearestBooth?.id : selectedBoothId;

    booths.forEach((booth) => {
      const isHighlighted = booth.id === highlightedId;
      const marker = L.marker([booth.latitude, booth.longitude], {
        icon: createBoothIcon(isHighlighted)
      });

      marker.bindPopup(buildBoothPopupNode(booth, isHighlighted));
      marker.on('click', () => {
        if (interactive && serviceMode === 'BOOTH') {
          onBoothSelectRef.current?.(booth.id);
        }
      });
      marker.addTo(layerGroup);
    });

    // 3. Render Customer Kos Pin & Dashed Route Polyline in Home-Service mode
    if (serviceMode === 'HOME_SERVICE' && customerPin) {
      const insideAnyZone = zones.some((zone) => {
        if (zone.coordinates.length < 3) return false;
        let inside = false;
        for (let i = 0, j = zone.coordinates.length - 1; i < zone.coordinates.length; j = i++) {
          const [latI, lngI] = zone.coordinates[i];
          const [latJ, lngJ] = zone.coordinates[j];
          const intersects =
            lngI > customerPin.lng !== lngJ > customerPin.lng &&
            customerPin.lat <
              ((latJ - latI) * (customerPin.lng - lngI)) / (lngJ - lngI) + latI;
          if (intersects) inside = !inside;
        }
        return inside;
      });

      if (nearestBooth) {
        const routeLine = L.polyline(
          [
            [nearestBooth.latitude, nearestBooth.longitude],
            [customerPin.lat, customerPin.lng]
          ],
          {
            color: insideAnyZone ? '#34d399' : '#fb7185',
            weight: 3.5,
            opacity: 0.9,
            dashArray: '8, 10'
          }
        );

        if (typeof distanceKm === 'number') {
          const routeLabel = document.createElement('span');
          routeLabel.className = 'text-xs font-semibold';
          routeLabel.textContent = `Rute Terdekat: ${distanceKm.toFixed(2)} km`;
          routeLine.bindTooltip(routeLabel, { permanent: false, direction: 'center' });
        }

        routeLine.addTo(layerGroup);
      }

      const kosMarker = L.marker([customerPin.lat, customerPin.lng], {
        icon: createKosIcon(insideAnyZone),
        draggable: interactive
      });

      kosMarker.bindPopup(
        buildKosPopupNode(customerPin, distanceKm, nearestBooth?.name)
      );

      if (interactive) {
        kosMarker.on('dragend', () => {
          const pos = kosMarker.getLatLng();
          onPinChangeRef.current?.({
            lat: Number(pos.lat.toFixed(6)),
            lng: Number(pos.lng.toFixed(6))
          });
        });
      }

      kosMarker.addTo(layerGroup);
    }
  }, [booths, zones, serviceMode, customerPin, nearestBooth, selectedBoothId, distanceKm, interactive]);

  return (
    <div className="campuscut-map relative isolate z-0 min-w-0 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-xl">
      <div ref={mapContainerRef} className={`min-w-0 w-full ${heightClass}`} />

      {/* Map Legend Overlay */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-2 rounded-xl border border-slate-800/90 bg-slate-950/90 px-3 py-2 text-[11px] text-slate-300 backdrop-blur-md">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
          Booth Terdekat/Aktif
        </span>
        {serviceMode === 'HOME_SERVICE' && customerPin && (
          <>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              Pin Kos (Geser/Klik)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-dashed border-emerald-400" />
              Rute Haversine
            </span>
          </>
        )}
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-emerald-400 bg-emerald-500/20" />
          Zona Layanan
        </span>
      </div>
    </div>
  );
}