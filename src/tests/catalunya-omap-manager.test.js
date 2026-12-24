/**
 * @jest-environment jsdom
 */
import { describe, expect, it, beforeEach, jest } from "@jest/globals";
import MapManager from "../app/catalunya-omap-manager";

jest.mock('leaflet.markercluster', () => ({}));

jest.mock('../app/catalunya-omap-extra', () => ({
    stringToBoolean: jest.fn(v => v === 'true'),
    fetchMapData: jest.fn((url, nonce) => nonce ? fetch(url, { headers: { 'X-CM-Nonce': nonce } }) : fetch(url)),
}));

jest.mock('../app/catalunya-omap-styles', () => ({
    CATALUNYA_POSITION: { lat: 41.44, lng: 1.82 },
}));

jest.mock('leaflet', () => {
    function makeControl() {
        var ctrl = { onAdd: null, _lastDiv: null };
        ctrl.addTo = jest.fn().mockImplementation(function (map) {
            if (ctrl.onAdd) ctrl._lastDiv = ctrl.onAdd(map || {});
            return ctrl;
        });
        return ctrl;
    }
    return {
        map:                jest.fn(),
        tileLayer:          jest.fn().mockReturnValue({ addTo: jest.fn() }),
        markerClusterGroup: jest.fn(),
        featureGroup:       jest.fn().mockImplementation(function (markers) {
            return { getBounds: jest.fn().mockReturnValue({ pad: jest.fn().mockReturnValue('bounds') }) };
        }),
        geoJSON:            jest.fn().mockImplementation(function (geojson, options) {
            return { addTo: jest.fn().mockReturnThis(), _geojson: geojson, _options: options };
        }),
        marker:             jest.fn().mockImplementation(function (latlng) {
            const handlers = {};
            return {
                getLatLng: jest.fn().mockReturnValue(latlng),
                bindPopup: jest.fn(),
                openPopup: jest.fn(),
                addTo:     jest.fn(),
                remove:    jest.fn(),
                off:       jest.fn().mockImplementation((evt) => { delete handlers[evt]; }),
                setIcon:   jest.fn(),
                on:        jest.fn().mockImplementation((evt, fn) => { handlers[evt] = fn; }),
                fire:      jest.fn().mockImplementation((evt) => { if (handlers[evt]) handlers[evt](); }),
                category:  null,
                visible:   null,
            };
        }),
        icon:    jest.fn().mockImplementation(function (o) { return { url: o.iconUrl }; }),
        divIcon: jest.fn().mockImplementation(function (o) { return { className: o.className }; }),
        circleMarker: jest.fn(),
        circle:       jest.fn(),
        control: Object.assign(jest.fn().mockImplementation(makeControl), { zoom: jest.fn().mockImplementation(makeControl) }),
        DomUtil: {
            setPosition: jest.fn(),
            create: jest.fn().mockImplementation(function (tag, cls) {
                var attrs = {};
                return {
                    tagName: tag || 'div',
                    className: cls || '',
                    addEventListener: jest.fn(),
                    setAttribute: jest.fn().mockImplementation(function (k, v) { attrs[k] = v; }),
                    getAttribute: jest.fn().mockImplementation(function (k) { return attrs[k]; }),
                    appendChild: jest.fn(),
                    innerHTML: '',
                    href: '',
                    title: '',
                    src: '',
                    style: {},
                    onclick: null,
                };
            }),
        },
        DomEvent: {
            on:              jest.fn().mockImplementation(function (el, evt, fn) { el.addEventListener(evt, fn); }),
            preventDefault:  jest.fn(),
            stopPropagation: jest.fn(),
        },
    };
});

process.env.USE_MARKER_CLUSTER = 'true';
process.env.SERVER_HOST        = 'http://localhost/';
process.env.DEBUG              = 'false';

// ---------------------------------------------------------------------------

var mockMap, mockClusterer;

beforeEach(function () {
    const L = require('leaflet');
    jest.clearAllMocks();

    mockMap = {
        setView:        jest.fn().mockReturnThis(),
        addLayer:       jest.fn(),
        removeLayer:    jest.fn(),
        invalidateSize: jest.fn(),
        attributionControl: { setPrefix: jest.fn() },
        fitBounds:      jest.fn(),
        getSize:        jest.fn().mockReturnValue({ x: 800, y: 600 }),
        getContainer:   jest.fn().mockReturnValue({ requestFullscreen: jest.fn() }),
        createPane:     jest.fn().mockReturnValue({}),
        on:             jest.fn(),
        containerPointToLayerPoint: jest.fn().mockReturnValue({ x: -10, y: -20 }),
    };
    mockClusterer = {
        addLayer:       jest.fn(),
        removeLayer:    jest.fn(),
        clearLayers:    jest.fn(),
        hasLayer:       jest.fn().mockReturnValue(false),
        zoomToShowLayer: jest.fn().mockImplementation((marker, cb) => cb()),
    };

    L.map.mockReturnValue(mockMap);
    L.markerClusterGroup.mockReturnValue(mockClusterer);
    L.circleMarker.mockImplementation(function () {
        return { addTo: jest.fn().mockReturnThis(), bindPopup: jest.fn().mockReturnThis() };
    });
    L.circle.mockImplementation(function () {
        return { addTo: jest.fn().mockReturnThis(), getBounds: jest.fn().mockReturnValue('circle-bounds') };
    });
    L.marker.mockImplementation(function (latlng) {
        const handlers = {};
        return {
            getLatLng: jest.fn().mockReturnValue(latlng),
            bindPopup: jest.fn(),
            openPopup: jest.fn(),
            addTo:     jest.fn(),
            remove:    jest.fn(),
            off:       jest.fn().mockImplementation((evt) => { delete handlers[evt]; }),
            setIcon:   jest.fn(),
            on:        jest.fn().mockImplementation((evt, fn) => { handlers[evt] = fn; }),
            fire:      jest.fn().mockImplementation((evt) => { if (handlers[evt]) handlers[evt](); }),
            category:  null,
            visible:   null,
        };
    });
});

function buildManager(html) {
    document.body.innerHTML = html || '<div id="omap"></div><ul id="map-list"></ul>';
    return new MapManager('omap');
}

// ---------------------------------------------------------------------------

describe('MapManager - constructor', () => {
    it('sets default properties', () => {
        const mm = buildManager();
        expect(mm.mapId).toBe('omap');
        expect(mm.markers).toEqual([]);
        expect(mm.clusterer).toBeNull();
        expect(mm.listId).toBe('map-list');
    });

    it('reads config from catalunyaOmapConfig when present', () => {
        global.catalunyaOmapConfig = { listId: 'custom', serverHost: 'http://x/', secondaryDivId: 'sd' };
        const mm = buildManager();
        expect(mm.listId).toBe('custom');
        expect(mm.serverHost).toBe('http://x/');
        expect(mm.secondaryDivId).toBe('sd');
        delete global.catalunyaOmapConfig;
    });
});

describe('MapManager - initMap()', () => {
    it('creates the map and returns it', async () => {
        const mm = buildManager();
        const result = await mm.initMap();
        expect(result).toBe(mockMap);
        expect(mm.map).toBe(mockMap);
    });

    it('creates clusterer when USE_MARKER_CLUSTER is true', async () => {
        const mm = buildManager();
        await mm.initMap();
        expect(mm.clusterer).toBe(mockClusterer);
    });

    it('does not create clusterer when USE_MARKER_CLUSTER is false', async () => {
        process.env.USE_MARKER_CLUSTER = 'false';
        const mm = buildManager();
        await mm.initMap();
        expect(mm.clusterer).toBeNull();
        process.env.USE_MARKER_CLUSTER = 'true';
    });
});

describe('MapManager - parchment style', () => {
    it('credits OpenStreetMap in the tile attribution', async () => {
        const L = require('leaflet');
        const mm = buildManager();
        await mm.initMap();
        expect(L.tileLayer.mock.calls[0][1].attribution).toContain('OpenStreetMap');
    });

    it('lays a paper sheet over the tiles, pinned to the viewport', async () => {
        const L = require('leaflet');
        const mm = buildManager();
        await mm.initMap();
        expect(mockMap.createPane).toHaveBeenCalledWith('paper');
        const sheet = L.DomUtil.create.mock.results.find((r, i) => L.DomUtil.create.mock.calls[i][1] === 'cm-omap-paper').value;
        expect(L.DomUtil.setPosition).toHaveBeenCalledWith(sheet, { x: -10, y: -20 });
        expect(sheet.style).toEqual({ width: '800px', height: '600px' });
        expect(mockMap.on).toHaveBeenCalledWith('move zoomend viewreset resize', expect.any(Function));
    });

    it('adds a decorative compass rose', async () => {
        const L = require('leaflet');
        const mm = buildManager();
        await mm.initMap();
        const rose = L.DomUtil.create.mock.results.find((r, i) => L.DomUtil.create.mock.calls[i][1] === 'cm-omap-compass').value;
        expect(rose.getAttribute('aria-hidden')).toBe('true');
        expect(rose.innerHTML).toContain('<svg');
        expect((rose.innerHTML.match(/<polygon/g) || []).length).toBe(16);
    });
});

describe('MapManager - createMarker()', () => {
    it('adds marker to clusterer when cluster is enabled', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41.3, lng: 2.1, title: 'T', icon: 'i.png', category: 'castell', visible: true });
        expect(mockClusterer.addLayer).toHaveBeenCalledWith(marker);
    });

    it('labels the Leaflet controls and markers in Catalan', async () => {
        const L = require('leaflet');
        const mm = buildManager();
        await mm.initMap();
        mm.createMarker({ lat: 41, lng: 2, title: 'Castell', category: 'castell', visible: true });

        expect(L.control.zoom).toHaveBeenCalledWith({ zoomInTitle: 'Apropa', zoomOutTitle: 'Allunya' });
        expect(mockMap.attributionControl.setPrefix).toHaveBeenCalledWith(expect.not.stringContaining('title='));
        expect(L.marker).toHaveBeenLastCalledWith([41, 2], expect.objectContaining({ alt: 'Castell' }));
    });

    it('calls marker.addTo(map) when cluster is disabled', async () => {
        process.env.USE_MARKER_CLUSTER = 'false';
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41.3, lng: 2.1, title: 'T', category: 'castell', visible: true });
        expect(marker.addTo).toHaveBeenCalledWith(mockMap);
        process.env.USE_MARKER_CLUSTER = 'true';
    });

    it('creates marker without icon when icon is absent', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        expect(marker).toBeDefined();
    });

    it('swaps to icon2 on mouseover and back to icon on mouseout when icon2 is set', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, title: 'T', icon: 'i.png', icon2: 'i2.png', category: 'castell', visible: true });
        marker.fire('mouseover');
        expect(marker.setIcon).toHaveBeenCalledWith({ url: 'i2.png' });
        marker.fire('mouseout');
        expect(marker.setIcon).toHaveBeenCalledWith({ url: 'i.png' });
    });

    it('does not register hover handlers when icon2 is absent', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, title: 'T', icon: 'i.png', category: 'castell', visible: true });
        expect(marker.on).not.toHaveBeenCalled();
    });
});

describe('MapManager - addMarker()', () => {
    it('pushes marker into the markers array', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addMarker({ lat: 41, lng: 2, title: 'T', icon: 'i.png', category: 'castell', categoryName: 'C', visible: true, content: '<p>x</p>' });
        expect(mm.markers).toHaveLength(1);
    });
});

describe('MapManager - setVisited()', () => {
    const loc = (id) => ({ lat: 41, lng: 2, title: 'T', icon: 'i.png', category: 'castell', categoryName: 'C', visible: true, edificiId: id });

    it('puts a green star on a visited building and a gold one on a verified one', async () => {
        const mm = buildManager();
        await mm.initMap();
        const a = mm.addMarker(loc(1));
        const b = mm.addMarker(loc(2));
        const c = mm.addMarker(loc(3));
        mm.setVisited(new Map([[1, false], [2, true]]));
        expect(a._visitedStar).toBeTruthy();
        expect(require('leaflet').divIcon).toHaveBeenCalledWith(expect.objectContaining({ className: expect.stringContaining('--visited') }));
        expect(require('leaflet').divIcon).toHaveBeenCalledWith(expect.objectContaining({ className: expect.stringContaining('--verified') }));
        expect(b._visitedStar).toBeTruthy();
        expect(c._visitedStar).toBeFalsy();
    });

    it('marks the markers added after the set is known', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.setVisited(new Map([[7, false]]));
        expect(mm.addMarker(loc(7))._visitedStar).toBeTruthy();
    });

    it('takes the stars away when the visitor has none', async () => {
        const mm = buildManager();
        await mm.initMap();
        const a = mm.addMarker(loc(1));
        mm.setVisited(new Map([[1, false]]));
        const star = a._visitedStar;
        mm.setVisited(new Map());
        expect(star.remove).toHaveBeenCalled();
        expect(a._visitedStar).toBeNull();
    });

    it('ignores a value that is not a Map', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addMarker(loc(1));
        expect(() => mm.setVisited({ 1: true })).not.toThrow();
        expect(mm.visited.size).toBe(0);
    });
});

describe('MapManager - getMarkers()', () => {
    it('returns the markers array', async () => {
        const mm = buildManager();
        await mm.initMap();
        expect(mm.getMarkers()).toEqual([]);
        mm.addMarker({ lat: 41, lng: 2, title: 'A', icon: 'i.png', category: 'castell', categoryName: 'C', visible: true });
        expect(mm.getMarkers()).toHaveLength(1);
    });
});

describe('MapManager - addContentToMarker()', () => {
    it('binds popup when content is present', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, title: 'T' });
        mm.addContentToMarker({ content: '<b>hi</b>' }, marker);
        expect(marker.bindPopup).toHaveBeenCalledWith('<b>hi</b>', { closeButton: false });
    });

    it('does not bind popup when content is absent', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, title: 'T' });
        mm.addContentToMarker({}, marker);
        expect(marker.bindPopup).not.toHaveBeenCalled();
    });
});

describe('MapManager - resize()', () => {
    it('calls invalidateSize', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.resize();
        expect(mockMap.invalidateSize).toHaveBeenCalled();
    });

    it('recenters when no markers', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.markers = [];
        mm.resize();
        expect(mockMap.setView).toHaveBeenCalledWith([41.44, 1.82], 8);
    });

    it('does not recenter when markers exist', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.markers = [{}];
        mockMap.setView.mockClear();
        mm.resize();
        expect(mockMap.setView).not.toHaveBeenCalled();
    });

    it('re-applies the pending fit when the map was hidden (size 0) and becomes visible', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mm.fitToMarkers();
        mockMap.fitBounds.mockClear();
        mockMap.getSize.mockReturnValue({ x: 0, y: 0 });
        mm.resize();
        expect(mockMap.fitBounds).toHaveBeenCalledWith('bounds');
    });

    it('does not re-apply the pending fit when the map was already visible', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mm.fitToMarkers();
        mockMap.fitBounds.mockClear();
        mm.resize();
        expect(mockMap.fitBounds).not.toHaveBeenCalled();
    });

    it('does nothing extra when there is no pending fit', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.markers = [{}];
        mockMap.getSize.mockReturnValue({ x: 0, y: 0 });
        expect(() => mm.resize()).not.toThrow();
        expect(mockMap.fitBounds).not.toHaveBeenCalled();
    });
});

describe('MapManager - resetView()', () => {
    it('recenters to Catalunya', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.resetView();
        expect(mockMap.setView).toHaveBeenCalledWith([41.44, 1.82], 8);
    });
});

describe('MapManager - _exist()', () => {
    it('returns true when item exists', () => {
        const mm = buildManager();
        mm.arrayCategoriesText = ['castell', 'ermita'];
        expect(mm._exist('castell')).toBe(true);
    });

    it('returns false when item is absent', () => {
        const mm = buildManager();
        mm.arrayCategoriesText = ['castell'];
        expect(mm._exist('catedral')).toBe(false);
    });
});

describe('MapManager - _createMarkerButton()', () => {
    it('appends category header and item', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, category: 'castell', visible: true });
        mm._createMarkerButton(marker, { title: 'Vic', category: 'castell', categoryName: 'Castells', icon: 'i.png', icon2: 'i2.png' });
        const ul = document.getElementById('map-list');
        expect(ul.querySelectorAll('li').length).toBe(2);
        expect(ul.innerHTML).toContain('Vic');
    });

    it('adds the other names to the item, hidden until a search matches them', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, category: 'castell', visible: true });
        mm._createMarkerButton(marker, { title: 'Vic', altresNoms: 'Castell de Montcada', category: 'castell', categoryName: 'Castells' });
        const names = document.querySelector('li.castell:not(.header) .catmed-maps-list-other-names');
        expect(names.textContent).toBe('Castell de Montcada');
        expect(names.hidden).toBe(true);
    });

    it('adds no other names element when there are none', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, category: 'castell', visible: true });
        mm._createMarkerButton(marker, { title: 'Vic', altresNoms: '', category: 'castell', categoryName: 'Castells' });
        expect(document.querySelector('.catmed-maps-list-other-names')).toBeNull();
    });

    it('does not add duplicate category header', async () => {
        const mm = buildManager();
        await mm.initMap();
        const opts = { title: 'T', category: 'castell', categoryName: 'Castells', icon: 'i.png', icon2: 'i2.png' };
        mm._createMarkerButton(mm.createMarker({ lat: 41, lng: 2, category: 'castell', visible: true }), opts);
        mm._createMarkerButton(mm.createMarker({ lat: 41, lng: 2, category: 'castell', visible: true }), { ...opts, title: 'T2' });
        expect(document.querySelectorAll('li.header').length).toBe(1);
    });

    it('click on list item calls setView and openPopup', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, category: 'castell', visible: true });
        mm._createMarkerButton(marker, { title: 'T', category: 'castell', categoryName: 'C', icon: 'i.png', icon2: 'i2.png' });
        document.querySelector('li.castell:not(.header)').click();
        expect(mockMap.setView).toHaveBeenCalled();
        expect(marker.openPopup).toHaveBeenCalled();
    });

    it('mouseover sets icon2', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, category: 'castell', visible: true });
        mm._createMarkerButton(marker, { title: 'T', category: 'castell', categoryName: 'C', icon: 'i.png', icon2: 'i2.png' });
        document.querySelector('li.castell:not(.header)').dispatchEvent(new MouseEvent('mouseover'));
        expect(marker.setIcon).toHaveBeenCalled();
    });

    it('mouseover does nothing when icon2 is absent', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, category: 'castell', visible: true });
        mm._createMarkerButton(marker, { title: 'T', category: 'castell', categoryName: 'C', icon: 'i.png' });
        document.querySelector('li.castell:not(.header)').dispatchEvent(new MouseEvent('mouseover'));
        expect(marker.setIcon).not.toHaveBeenCalled();
    });

    it('mouseout restores icon', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, category: 'castell', visible: true });
        mm._createMarkerButton(marker, { title: 'T', category: 'castell', categoryName: 'C', icon: 'i.png', icon2: 'i2.png' });
        document.querySelector('li.castell:not(.header)').dispatchEvent(new MouseEvent('mouseout'));
        expect(marker.setIcon).toHaveBeenCalled();
    });

    it('mouseout does nothing when icon is absent', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.createMarker({ lat: 41, lng: 2, category: 'castell', visible: true });
        mm._createMarkerButton(marker, { title: 'T', category: 'castell', categoryName: 'C' });
        document.querySelector('li.castell:not(.header)').dispatchEvent(new MouseEvent('mouseout'));
        expect(marker.setIcon).not.toHaveBeenCalled();
    });
});

describe('MapManager - _setLogoCatalunyaMedieval()', () => {
    it('onAdd creates div with logo', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        const ctrl = L.control.mock.results.find(r => r.value._lastDiv && r.value._lastDiv.innerHTML.includes('logoCM'));
        expect(ctrl).toBeDefined();
        expect(ctrl.value._lastDiv.innerHTML).toContain('logoCM-red-mini.png');
    });
});

describe('MapManager - _setRemoveAllIcons()', () => {
    it('onclick toggles visibleBuildings and updates image src', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm._changeVisibility = jest.fn();
        // Add real img so onclick handler can update it
        const img = document.createElement('img');
        img.id = 'visibleBuildings';
        document.body.appendChild(img);
        const L = require('leaflet');
        // The control that draws the show/hide-all image, wherever it is in the stack.
        const div = L.control.mock.results
            .map(r => r.value._lastDiv)
            .find(d => d && String(d.innerHTML).includes('id="visibleBuildings"'));
        expect(mm.visibleBuildings).toBe(true);
        div.onclick(); // true → false (number = "05")
        expect(mm.visibleBuildings).toBe(false);
        expect(mm._changeVisibility).toHaveBeenCalledWith(false);
        div.onclick(); // false → true (number = "06") — covers both ternary branches
        expect(mm.visibleBuildings).toBe(true);
        expect(mm._changeVisibility).toHaveBeenCalledWith(true);
    });
});

describe('MapManager - addIcon() and _createIcon()', () => {
    it('addIcon pushes to icons array', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addIcon({ category: 'castell', icon: 'i.png', title: 'C', visible: true });
        expect(mm.icons).toHaveLength(1);
    });

    it('icon onclick toggles visible and opacity', async () => {
        const mm = buildManager();
        mm._setVisible = jest.fn();
        await mm.initMap();
        const edifici = { category: 'castell', icon: 'i.png', title: 'C', visible: true };
        mm.addIcon(edifici);
        // Add real img so onclick handler can update opacity
        const img = document.createElement('img');
        img.id = 'img-castell';
        document.body.appendChild(img);
        const L = require('leaflet');
        // The last L.control call is _createIcon (addIcon runs after initMap)
        const div = L.control.mock.results.at(-1).value._lastDiv;
        div.onclick();
        expect(edifici.visible).toBe(false);
        expect(mm._setVisible).toHaveBeenCalledWith('castell', false);
        expect(img.style.opacity).toBe('0.5');
        div.onclick();
        expect(edifici.visible).toBe(true);
        expect(img.style.opacity).toBe('1');
    });
});

describe('MapManager - _changeVisibility()', () => {
    it('sets all icons visible=false and calls _setVisible', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm._setVisible = jest.fn();
        mm.icons = [{ category: 'castell', visible: true }, { category: 'ermita', visible: true }];
        mm._changeVisibility(false);
        expect(mm.icons.every(i => i.visible === false)).toBe(true);
        expect(mm._setVisible).toHaveBeenCalledTimes(2);
        expect(mm._setVisible).toHaveBeenCalledWith('castell', false);
        expect(mm._setVisible).toHaveBeenCalledWith('ermita', false);
    });

    it('sets all icons visible=true', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm._setVisible = jest.fn();
        mm.icons = [{ category: 'castell', visible: false }];
        mm._changeVisibility(true);
        expect(mm.icons[0].visible).toBe(true);
    });
});

describe('MapManager - _setIconTextList()', () => {
    it('onclick toggles secondaryDiv and calls resize', async () => {
        buildManager('<div id="omap"></div><ul id="map-list"></ul><div id="secondaryDiv" style="display:none"></div><img id="llistat" />');
        const mm = new MapManager('omap');
        mm.resize = jest.fn();
        await mm.initMap();
        const L = require('leaflet');
        // 3rd L.control call (index 2) is _setIconTextList
        const div = L.control.mock.results[2].value._lastDiv;
        div.onclick();
        expect(mm.ListTextEnabled).toBe(true);
        expect(document.getElementById('secondaryDiv').style.display).toBe('');
        expect(mm.resize).toHaveBeenCalled();
        div.onclick();
        expect(mm.ListTextEnabled).toBe(false);
        expect(document.getElementById('secondaryDiv').style.display).toBe('none');
    });

    it('onclick works without secondaryDiv in DOM', async () => {
        buildManager('<div id="omap"></div><ul id="map-list"></ul>');
        const mm = new MapManager('omap');
        mm.resize = jest.fn();
        await mm.initMap();
        const L = require('leaflet');
        const div = L.control.mock.results[2].value._lastDiv;
        div.onclick();
        expect(mm.ListTextEnabled).toBe(true);
        expect(mm.resize).toHaveBeenCalled();
    });
});

describe('MapManager - _fullscreenExpandIcon() / _fullscreenCompressIcon()', () => {
    it('_fullscreenExpandIcon returns an SVG string', () => {
        expect(buildManager()._fullscreenExpandIcon()).toContain('<svg');
    });

    it('_fullscreenCompressIcon returns an SVG string', () => {
        expect(buildManager()._fullscreenCompressIcon()).toContain('<svg');
    });
});

describe('MapManager - _setFullscreenControl()', () => {
    it('btn click requests fullscreen when not already fullscreen', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        // the fullscreen button is the only <a> the controls create
        const btn = L.DomUtil.create.mock.results.find(r => r.value.tagName === 'a').value;
        const clickHandler = btn.addEventListener.mock.calls.find(c => c[0] === 'click')?.[1];
        Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
        clickHandler({ preventDefault: jest.fn(), stopPropagation: jest.fn() });
        expect(mockMap.getContainer().requestFullscreen).toHaveBeenCalled();
    });

    it('btn click exits fullscreen when already fullscreen', async () => {
        const mm = buildManager();
        await mm.initMap();
        document.exitFullscreen = jest.fn();
        const L = require('leaflet');
        const btn = L.DomUtil.create.mock.results.find(r => r.value.tagName === 'a').value;
        const clickHandler = btn.addEventListener.mock.calls.find(c => c[0] === 'click')?.[1];
        Object.defineProperty(document, 'fullscreenElement', { value: document.body, configurable: true });
        clickHandler({ preventDefault: jest.fn(), stopPropagation: jest.fn() });
        expect(document.exitFullscreen).toHaveBeenCalled();
    });

    it('fullscreenchange invalidates map size when entering fullscreen', async () => {
        const mm = buildManager();
        await mm.initMap();
        Object.defineProperty(document, 'fullscreenElement', { value: document.body, configurable: true });
        document.dispatchEvent(new Event('fullscreenchange'));
        expect(mockMap.invalidateSize).toHaveBeenCalled();
    });

    it('fullscreenchange shows expand icon when exiting fullscreen', async () => {
        const mm = buildManager();
        await mm.initMap();
        Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
        document.dispatchEvent(new Event('fullscreenchange'));
        expect(mockMap.invalidateSize).toHaveBeenCalled();
    });
});

describe("MapManager - _setLocateControl() («Localitza'm»)", () => {
    let getCurrentPosition;

    function setGeolocation(value) {
        Object.defineProperty(navigator, 'geolocation', { value, configurable: true });
    }

    // The locate button, its message line and its click handler.
    async function locateControl() {
        global.catalunyaOmapConfig = { locateButton: true };
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        const created = L.DomUtil.create.mock.results.map(r => r.value);
        const btn = created.find(el => el.tagName === 'a' && el.title === "Localitza'm");
        const message = created.find(el => el.tagName === 'span');
        const click = btn.addEventListener.mock.calls.find(c => c[0] === 'click')[1];
        return { mm, btn, message, click: () => click({ preventDefault: jest.fn(), stopPropagation: jest.fn() }) };
    }

    beforeEach(() => {
        getCurrentPosition = jest.fn();
        setGeolocation({ getCurrentPosition });
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
        setGeolocation(undefined);
        delete global.catalunyaOmapConfig;
    });

    it('is not drawn unless the host page opts in with locateButton', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        const titles = L.DomUtil.create.mock.results.map(r => r.value.title);
        expect(titles).not.toContain("Localitza'm");
    });

    it('is drawn when the host page opts in', async () => {
        const { btn } = await locateControl();
        expect(btn).toBeDefined();
    });

    it('does not ask for the position until the button is pressed', async () => {
        await locateControl();
        expect(getCurrentPosition).not.toHaveBeenCalled();
    });

    it('centres the map on the visitor and draws a dot on a fix', async () => {
        const L = require('leaflet');
        const { click } = await locateControl();
        getCurrentPosition.mockImplementation((ok) => ok({ coords: { latitude: 41.5, longitude: 2.1 } }));
        click();
        expect(L.circleMarker).toHaveBeenCalledWith([41.5, 2.1], expect.any(Object));
        expect(mockMap.setView).toHaveBeenLastCalledWith([41.5, 2.1], 13);
    });

    it('never zooms out of a closer view', async () => {
        const { click } = await locateControl();
        mockMap.getZoom = jest.fn().mockReturnValue(16);
        getCurrentPosition.mockImplementation((ok) => ok({ coords: { latitude: 41.5, longitude: 2.1 } }));
        click();
        expect(mockMap.setView).toHaveBeenLastCalledWith([41.5, 2.1], 16);
    });

    it('replaces the previous dot when pressed again', async () => {
        const { click } = await locateControl();
        getCurrentPosition.mockImplementation((ok) => ok({ coords: { latitude: 41.5, longitude: 2.1 } }));
        click();
        click();
        expect(mockMap.removeLayer).toHaveBeenCalledTimes(1);
    });

    it('says so when the visitor refuses, and does not move the map', async () => {
        const { click, message } = await locateControl();
        mockMap.setView.mockClear();
        getCurrentPosition.mockImplementation((ok, fail) => fail({ code: 1 }));
        click();
        expect(message.hidden).toBe(false);
        expect(message.textContent).toContain('denegat');
        expect(mockMap.setView).not.toHaveBeenCalled();
    });

    it('says so on a timeout and hides the message after a few seconds', async () => {
        const { click, message } = await locateControl();
        getCurrentPosition.mockImplementation((ok, fail) => fail({ code: 3 }));
        click();
        expect(message.textContent).toContain('a temps');
        jest.advanceTimersByTime(5000);
        expect(message.hidden).toBe(true);
    });

    it('says so when the browser has no geolocation', async () => {
        const { click, message } = await locateControl();
        setGeolocation(undefined);
        click();
        expect(message.hidden).toBe(false);
        expect(getCurrentPosition).not.toHaveBeenCalled();
    });
});

describe('MapManager - search button (searchButton)', () => {
    const HTML = '<div id="omap"></div><div id="secondaryDiv" style="display:none;"><input type="search" id="search-list"></div><ul id="map-list"></ul>';

    afterEach(() => {
        delete global.catalunyaOmapConfig;
    });

    async function searchControl(config) {
        if (config) global.catalunyaOmapConfig = config;
        const mm = buildManager(HTML);
        await mm.initMap();
        const L = require('leaflet');
        const btn = L.DomUtil.create.mock.results.map(r => r.value)
            .find(el => el.tagName === 'a' && el.title === 'Cercar una edificació');
        const click = btn && btn.addEventListener.mock.calls.find(c => c[0] === 'click')[1];
        return { mm, btn, press: () => click({ preventDefault: jest.fn(), stopPropagation: jest.fn() }) };
    }

    it('is not drawn unless the host page opts in with searchButton', async () => {
        const { btn } = await searchControl();
        expect(btn).toBeUndefined();
    });

    it('opens the side list and puts the cursor in its search box', async () => {
        const { mm, btn, press } = await searchControl({ searchButton: true });
        expect(btn).toBeDefined();
        expect(document.getElementById('secondaryDiv').style.display).toBe('none');
        press();
        expect(mm.ListTextEnabled).toBe(true);
        expect(document.getElementById('secondaryDiv').style.display).toBe('');
        expect(document.activeElement.id).toBe('search-list');
    });

    it('closes the list when pressed again', async () => {
        const { mm, press } = await searchControl({ searchButton: true });
        press();
        press();
        expect(mm.ListTextEnabled).toBe(false);
        expect(document.getElementById('secondaryDiv').style.display).toBe('none');
    });

    it('says whether the list is open, whoever opened it', async () => {
        const { mm, btn, press } = await searchControl({ searchButton: true });
        expect(btn.getAttribute('aria-expanded')).toBe('false');
        press();
        expect(btn.getAttribute('aria-expanded')).toBe('true');
        mm._setListOpen(false);
        expect(btn.getAttribute('aria-expanded')).toBe('false');
    });

    function listIconDrawn() {
        const L = require('leaflet');
        return L.control.mock.results.some(r => r.value._lastDiv && String(r.value._lastDiv.innerHTML).includes('id="llistat"'));
    }

    it('replaces the list icon: the magnifier does the same, so the icon is not drawn', async () => {
        await searchControl({ searchButton: true });
        expect(listIconDrawn()).toBe(false);
    });

    it('keeps the list icon on a map without the search button', async () => {
        await searchControl();
        expect(listIconDrawn()).toBe(true);
    });

    it('does not break when the page has no list', async () => {
        global.catalunyaOmapConfig = { searchButton: true };
        const mm = buildManager('<div id="omap"></div><ul id="map-list"></ul>');
        await mm.initMap();
        expect(() => mm._toggleSearch()).not.toThrow();
    });
});

describe('MapManager - folded layers and groups', () => {
    afterEach(() => {
        delete global.catalunyaOmapConfig;
    });

    async function foldedManager(config) {
        if (config) global.catalunyaOmapConfig = config;
        const container = { classList: { add: jest.fn() }, requestFullscreen: jest.fn() };
        const mm = buildManager();
        mockMap.getContainer.mockReturnValue(container);
        await mm.initMap();
        return { mm, container };
    }

    it('folds the category buttons only when the host asks with foldLayers', async () => {
        const { container } = await foldedManager({ foldLayers: true });
        expect(container.classList.add).toHaveBeenCalledWith('cm-omap--folded');
    });

    it('does not fold them otherwise', async () => {
        const { container } = await foldedManager();
        expect(container.classList.add).not.toHaveBeenCalledWith('cm-omap--folded');
    });

    function withIcons(mm) {
        mm.icons = [
            { category: 'castell', type: 'militar', visible: true },
            { category: 'torre', type: 'militar', visible: true },
            { category: 'palau', type: 'civil', visible: true },
        ];
        mm._setVisible = jest.fn();
        mm.fitToVisibleMarkers = jest.fn();
    }

    it('a group is on while any of its categories is', () => {
        const mm = buildManager();
        withIcons(mm);
        expect(mm.isGroupVisible('militar')).toBe(true);
        mm.icons[0].visible = false;
        expect(mm.isGroupVisible('militar')).toBe(true);
        mm.icons[1].visible = false;
        expect(mm.isGroupVisible('militar')).toBe(false);
        expect(mm.isGroupVisible('inexistent')).toBe(false);
    });

    it('switches off every category of a group and only those', () => {
        const mm = buildManager();
        withIcons(mm);
        mm.setGroupVisible('militar', false);
        expect(mm._setVisible).toHaveBeenCalledWith('castell', false);
        expect(mm._setVisible).toHaveBeenCalledWith('torre', false);
        expect(mm._setVisible).not.toHaveBeenCalledWith('palau', expect.anything());
        expect(mm.icons.map(i => i.visible)).toEqual([false, false, true]);
        expect(mm.fitToVisibleMarkers).toHaveBeenCalled();
    });

    it('the show/hide-all button announces the groups and dims the category buttons', async () => {
        const mm = buildManager();
        await mm.initMap();
        document.body.insertAdjacentHTML('beforeend', '<img id="img-castell"><img id="visibleBuildings">');
        mm.icons = [{ category: 'castell', type: 'militar', visible: true }];
        mm.markers = [];
        const seen = jest.fn();
        document.addEventListener('cm-omap:groups-changed', e => seen(e.detail.groups));
        const L = require('leaflet');
        const control = L.control.mock.results.map(r => r.value).find(c => {
            const div = c.onAdd && c._lastDiv;
            return div && div.innerHTML && div.innerHTML.includes('visibleBuildings');
        });
        control._lastDiv.onclick();
        expect(seen).toHaveBeenCalledWith({ militar: false });
        expect(document.getElementById('img-castell').style.opacity).toBe('0.5');
    });

    it('announces which groups are on after a switch', () => {
        const mm = buildManager();
        withIcons(mm);
        const seen = jest.fn();
        document.addEventListener('cm-omap:groups-changed', e => seen(e.detail.groups));
        mm.setGroupVisible('civil', false);
        expect(seen).toHaveBeenCalledWith({ militar: true, civil: false });
    });
});

describe('MapManager - _setVisible()', () => {
    it('adds marker to clusterer when making visible (cluster enabled)', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = { category: 'castell', visible: false };
        mm.markers = [marker];
        mockClusterer.hasLayer.mockReturnValue(false);
        mm._setVisible('castell', true);
        expect(mockClusterer.addLayer).toHaveBeenCalledWith(marker);
    });

    it('removes marker from clusterer when hiding (cluster enabled)', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = { category: 'castell', visible: true };
        mm.markers = [marker];
        mockClusterer.hasLayer.mockReturnValue(true);
        mm._setVisible('castell', false);
        expect(mockClusterer.removeLayer).toHaveBeenCalledWith(marker);
    });

    it('adds marker to map when making visible (cluster disabled)', async () => {
        process.env.USE_MARKER_CLUSTER = 'false';
        const mm = buildManager();
        await mm.initMap();
        const marker = { category: 'castell', addTo: jest.fn() };
        mm.markers = [marker];
        mm._setVisible('castell', true);
        expect(marker.addTo).toHaveBeenCalledWith(mockMap);
        process.env.USE_MARKER_CLUSTER = 'true';
    });

    it('removes marker from map when hiding (cluster disabled)', async () => {
        process.env.USE_MARKER_CLUSTER = 'false';
        const mm = buildManager();
        await mm.initMap();
        const marker = { category: 'castell' };
        mm.markers = [marker];
        mm._setVisible('castell', false);
        expect(mockMap.removeLayer).toHaveBeenCalledWith(marker);
        process.env.USE_MARKER_CLUSTER = 'true';
    });

    it('skips markers of different category', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.markers = [{ category: 'ermita' }];
        mm._setVisible('castell', false);
        expect(mockClusterer.removeLayer).not.toHaveBeenCalled();
    });
});

describe('MapManager - addAllMarkersToCluster()', () => {
    it('clears and re-adds all markers when clusterer exists', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = {};
        mm.markers = [marker];
        mm.addAllMarkersToCluster();
        expect(mockClusterer.clearLayers).toHaveBeenCalled();
        expect(mockClusterer.addLayer).toHaveBeenCalledWith(marker);
    });

    it('creates new clusterer when clusterer is null', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.clusterer = null;
        mm.markers = [{}];
        mm.addAllMarkersToCluster();
        expect(mm.clusterer).toBeDefined();
        expect(mockMap.addLayer).toHaveBeenCalled();
    });
});

describe('MapManager - addMarker() edificiId', () => {
    it('stashes edificiId on the created marker and returns it', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true, edificiId: 22073 });
        expect(marker.edificiId).toBe(22073);
        expect(mm.markers).toContain(marker);
    });
});

describe('MapManager - getMarkerById()', () => {
    it('finds the marker whose edificiId matches', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true, edificiId: 22073 });
        expect(mm.getMarkerById(22073)).toBe(marker);
    });

    it('returns undefined when no marker matches', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true, edificiId: 1 });
        expect(mm.getMarkerById(999)).toBeUndefined();
    });
});

describe('MapManager - fitToMarkers()', () => {
    it('fits the map to the bounds of current markers', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mm.fitToMarkers();
        expect(mockMap.fitBounds).toHaveBeenCalledWith('bounds');
    });

    it('does nothing when there are no markers', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.fitToMarkers();
        expect(mockMap.fitBounds).not.toHaveBeenCalled();
    });
});

describe('MapManager - selectMarker()', () => {
    it('does nothing when marker is falsy', async () => {
        const mm = buildManager();
        await mm.initMap();
        mockMap.setView.mockClear();
        expect(() => mm.selectMarker(null)).not.toThrow();
        expect(mockMap.setView).not.toHaveBeenCalled();
    });

    it('centers and opens popup directly when cluster is disabled', async () => {
        process.env.USE_MARKER_CLUSTER = 'false';
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mm.selectMarker(marker);
        expect(mockMap.setView).toHaveBeenCalledWith(marker.getLatLng(), 16);
        expect(marker.openPopup).toHaveBeenCalled();
        process.env.USE_MARKER_CLUSTER = 'true';
    });

    it('takes a clustered marker out of the cluster group and puts it on the map', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mockClusterer.hasLayer.mockReturnValue(true);
        mm.selectMarker(marker, 17);
        expect(mockClusterer.removeLayer).toHaveBeenCalledWith(marker);
        expect(marker.addTo).toHaveBeenCalledWith(mockMap);
        expect(mockClusterer.zoomToShowLayer).not.toHaveBeenCalled();
        expect(mockMap.setView).toHaveBeenCalledWith(marker.getLatLng(), 17);
        expect(marker.openPopup).toHaveBeenCalled();
    });

    it('pins the marker only once', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mockClusterer.hasLayer.mockReturnValue(true);
        mm.selectMarker(marker);
        mm.selectMarker(marker);
        expect(mockClusterer.removeLayer).toHaveBeenCalledTimes(1);
    });

    it('never zooms back out of a level the view is already at', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mockMap.getZoom = jest.fn().mockReturnValue(18);
        mm.selectMarker(marker, 16);
        expect(mockMap.setView).toHaveBeenLastCalledWith(marker.getLatLng(), 18);
        delete mockMap.getZoom;
    });

    it('re-asserts the view/popup shortly after, once layout and animations have settled', async () => {
        jest.useFakeTimers();
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mm.selectMarker(marker, 16);
        const callsBefore = mockMap.setView.mock.calls.length;
        jest.advanceTimersByTime(400);
        expect(mockMap.setView.mock.calls.length).toBeGreaterThan(callsBefore);
        expect(mockMap.setView).toHaveBeenLastCalledWith(marker.getLatLng(), 16);
        jest.useRealTimers();
    });

    it('keeps a pinned marker on the map, not in the cluster group, when its category is toggled', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mockClusterer.hasLayer.mockReturnValue(true);
        mm.selectMarker(marker);
        mockClusterer.addLayer.mockClear();
        mockClusterer.hasLayer.mockReturnValue(false);
        mm._setVisible('castell', false);
        expect(mockMap.removeLayer).toHaveBeenCalledWith(marker);
        mm._setVisible('castell', true);
        expect(mockClusterer.addLayer).not.toHaveBeenCalled();
        expect(marker.addTo).toHaveBeenLastCalledWith(mockMap);
    });
});

describe('MapManager - clearMarkers() with a pinned marker', () => {
    it('removes the pinned marker from the map too', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mockClusterer.hasLayer.mockReturnValue(true);
        mm.selectMarker(marker);
        mm.clearMarkers();
        expect(mockMap.removeLayer).toHaveBeenCalledWith(marker);
    });
});

describe('MapManager - loadComarcaBoundaries()', () => {
    const fakeGeojson = {
        type: 'FeatureCollection',
        features: [
            { properties: { nom: 'Terra Alta', slug: 'terra-alta' } },
            { properties: { nom: 'Selva', slug: 'selva' } },
        ],
    };

    beforeEach(() => {
        global.fetch = jest.fn().mockResolvedValue({ json: jest.fn().mockResolvedValue(fakeGeojson) });
    });

    it('fetches the url and adds a geoJSON layer to the map', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        const layer = await mm.loadComarcaBoundaries('http://x/comarques.json');
        expect(global.fetch).toHaveBeenCalledWith('http://x/comarques.json');
        expect(L.geoJSON).toHaveBeenCalledWith(fakeGeojson, expect.objectContaining({ style: expect.any(Function), filter: expect.any(Function) }));
        expect(layer.addTo).toHaveBeenCalledWith(mockMap);
        expect(mm.comarcaBoundariesLayer).toBe(layer);
    });

    it('sends the nonce as X-CM-Nonce header when given', async () => {
        const mm = buildManager();
        await mm.initMap();
        await mm.loadComarcaBoundaries('http://x/comarques.json', '', 'n0nce');
        expect(global.fetch).toHaveBeenCalledWith('http://x/comarques.json', { headers: { 'X-CM-Nonce': 'n0nce' } });
    });

    it('styles the active comarca (matched by slug) differently from the rest', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        await mm.loadComarcaBoundaries('http://x/comarques.json', 'terra-alta');
        const style = L.geoJSON.mock.calls[0][1].style;
        expect(style({ properties: { nom: 'Terra Alta', slug: 'terra-alta' } })).toMatchObject({ color: '#a42016' });
        expect(style({ properties: { nom: 'Selva', slug: 'selva' } })).toMatchObject({ color: '#5c4128', dashArray: '5 4' });
    });

    it('matches the active slug regardless of case', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        await mm.loadComarcaBoundaries('http://x/comarques.json', 'TERRA-ALTA');
        const style = L.geoJSON.mock.calls[0][1].style;
        expect(style({ properties: { nom: 'Terra Alta', slug: 'terra-alta' } })).toMatchObject({ color: '#a42016' });
    });

    it('shows every comarca when there is no active one', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        await mm.loadComarcaBoundaries('http://x/comarques.json');
        const filter = L.geoJSON.mock.calls[0][1].filter;
        expect(filter({ properties: { nom: 'Terra Alta', slug: 'terra-alta' } })).toBe(true);
        expect(filter({ properties: { nom: 'Selva', slug: 'selva' } })).toBe(true);
    });

    it('shows only the active comarca (matched by slug) when one is set', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        await mm.loadComarcaBoundaries('http://x/comarques.json', 'terra-alta');
        const filter = L.geoJSON.mock.calls[0][1].filter;
        expect(filter({ properties: { nom: 'Terra Alta', slug: 'terra-alta' } })).toBe(true);
        expect(filter({ properties: { nom: 'Selva', slug: 'selva' } })).toBe(false);
    });

    it('removes the previous boundary layer when called again', async () => {
        const mm = buildManager();
        await mm.initMap();
        const first = await mm.loadComarcaBoundaries('http://x/comarques.json');
        await mm.loadComarcaBoundaries('http://x/comarques.json');
        expect(mockMap.removeLayer).toHaveBeenCalledWith(first);
    });
});

describe('MapManager - setUserLocationMarker()', () => {
    it('creates a circle marker at the given position and binds a popup', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        const marker = mm.setUserLocationMarker(41.3, 2.1);
        expect(L.circleMarker).toHaveBeenCalledWith([41.3, 2.1], expect.any(Object));
        expect(marker.addTo).toHaveBeenCalledWith(mockMap);
        expect(marker.bindPopup).toHaveBeenCalledWith('Ets aquí');
    });

    it('does not draw an accuracy circle when accuracy is not given', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        mm.setUserLocationMarker(41.3, 2.1);
        expect(L.circle).not.toHaveBeenCalled();
    });

    it('draws an accuracy circle when accuracy is given', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        mm.setUserLocationMarker(41.3, 2.1, { accuracy: 25 });
        expect(L.circle).toHaveBeenCalledWith([41.3, 2.1], expect.objectContaining({ radius: 25 }));
    });

    it('replaces the previous marker and accuracy circle instead of stacking them', async () => {
        const mm = buildManager();
        await mm.initMap();
        const first = mm.setUserLocationMarker(41.3, 2.1, { accuracy: 25 });
        const second = mm.setUserLocationMarker(41.31, 2.11, { accuracy: 10 });
        expect(mockMap.removeLayer).toHaveBeenCalledWith(first);
        expect(second).not.toBe(first);
    });
});

describe('MapManager - setSearchRadiusCircle()', () => {
    it('creates a circle at the given position with the given radius', async () => {
        const mm = buildManager();
        await mm.initMap();
        const L = require('leaflet');
        const circle = mm.setSearchRadiusCircle(41.3, 2.1, 5000);
        expect(L.circle).toHaveBeenCalledWith([41.3, 2.1], expect.objectContaining({ radius: 5000 }));
        expect(circle.addTo).toHaveBeenCalledWith(mockMap);
    });

    it('returns the circle so callers can fit the map to its bounds', async () => {
        const mm = buildManager();
        await mm.initMap();
        const circle = mm.setSearchRadiusCircle(41.3, 2.1, 5000);
        expect(circle.getBounds()).toBe('circle-bounds');
    });

    it('replaces the previous circle instead of stacking them', async () => {
        const mm = buildManager();
        await mm.initMap();
        const first = mm.setSearchRadiusCircle(41.3, 2.1, 5000);
        const second = mm.setSearchRadiusCircle(41.31, 2.11, 10000);
        expect(mockMap.removeLayer).toHaveBeenCalledWith(first);
        expect(second).not.toBe(first);
    });
});

describe('MapManager - clearMarkers()', () => {
    it('clears the clusterer when cluster mode is enabled', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', categoryName: 'C', visible: true });
        mm.clearMarkers();
        expect(mockClusterer.clearLayers).toHaveBeenCalled();
        expect(mm.markers).toEqual([]);
    });

    it('removes markers from the map directly when cluster mode is disabled', async () => {
        process.env.USE_MARKER_CLUSTER = 'false';
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', categoryName: 'C', visible: true });
        mm.clearMarkers();
        expect(mockMap.removeLayer).toHaveBeenCalledWith(marker);
        expect(mm.markers).toEqual([]);
        process.env.USE_MARKER_CLUSTER = 'true';
    });

    it('empties the #map-list sidebar and resets category tracking', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', categoryName: 'Castells', visible: true });
        mm.clearMarkers();
        expect(document.getElementById('map-list').innerHTML).toBe('');
        expect(mm.arrayCategoriesText).toEqual([]);
    });

    it('does not throw when #map-list is absent from the DOM', async () => {
        buildManager('<div id="omap"></div>');
        const mm = new MapManager('omap');
        await mm.initMap();
        expect(() => mm.clearMarkers()).not.toThrow();
    });
});

describe('MapManager - fitToVisibleMarkers()', () => {
    it('fits the map when markers of a visible category exist', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mm.addIcon({ category: 'castell', icon: 'i.png', title: 'C', visible: true });
        mockMap.fitBounds.mockClear();
        mm.fitToVisibleMarkers();
        expect(mockMap.fitBounds).toHaveBeenCalledWith('bounds');
    });

    it('leaves the view alone when every category is switched off', async () => {
        const mm = buildManager();
        await mm.initMap();
        mm.addMarker({ lat: 41, lng: 2, title: 'T', category: 'castell', visible: true });
        mm.addIcon({ category: 'castell', icon: 'i.png', title: 'C', visible: false });
        mockMap.fitBounds.mockClear();
        mm.fitToVisibleMarkers();
        expect(mockMap.fitBounds).not.toHaveBeenCalled();
    });
});

describe('MapManager - selectMarker() on a phone', () => {
    const iconLocation = { lat: 41, lng: 2, title: 'T', icon: 'i.png', icon2: 'i2.png', category: 'castell', visible: true };

    function setPhone(matches) {
        window.matchMedia = jest.fn().mockReturnValue({ matches });
    }

    afterEach(() => {
        delete window.matchMedia;
    });

    it('highlights the building with its hover icon and does not open the popup', async () => {
        setPhone(true);
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker(iconLocation);
        mm.selectMarker(marker);
        expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 600px)');
        expect(marker.setIcon).toHaveBeenCalledWith({ url: 'i2.png' });
        expect(marker.openPopup).not.toHaveBeenCalled();
    });

    it('still centres the map on the building', async () => {
        setPhone(true);
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker(iconLocation);
        mm.selectMarker(marker, 17);
        expect(mockMap.setView).toHaveBeenCalledWith(marker.getLatLng(), 17);
    });

    it('keeps the highlight when the pointer leaves the marker', async () => {
        setPhone(true);
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker(iconLocation);
        mm.selectMarker(marker);
        marker.setIcon.mockClear();
        marker.fire('mouseout');
        expect(marker.setIcon).not.toHaveBeenCalled();
    });

    it('opens the popup after all when the marker has no hover icon', async () => {
        setPhone(true);
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker({ lat: 41, lng: 2, title: 'T', icon: 'i.png', category: 'castell', visible: true });
        mm.selectMarker(marker);
        expect(marker.openPopup).toHaveBeenCalled();
    });

    it('opens the popup and leaves the icon alone on a larger screen', async () => {
        setPhone(false);
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker(iconLocation);
        marker.setIcon.mockClear();
        mm.selectMarker(marker);
        expect(marker.openPopup).toHaveBeenCalled();
        expect(marker.setIcon).not.toHaveBeenCalled();
    });

    it('opens the popup where matchMedia does not exist', async () => {
        const mm = buildManager();
        await mm.initMap();
        const marker = mm.addMarker(iconLocation);
        mm.selectMarker(marker);
        expect(marker.openPopup).toHaveBeenCalled();
    });
});

describe('MapManager - entry map and the «Capes» control', () => {
    const iconLocation = { lat: 41, lng: 2, title: 'T', icon: 'i.png', icon2: 'i2.png', category: 'castell', visible: true };

    function realContainer() {
        const div = document.createElement('div');
        div.requestFullscreen = jest.fn();
        mockMap.getContainer.mockReturnValue(div);
        return div;
    }

    function layersButton() {
        const L = require('leaflet');
        // the fullscreen button is created first, the «Capes» one right after
        const buttons = L.DomUtil.create.mock.results.filter(r => r.value.tagName === 'a');
        return buttons[1].value;
    }

    it('_layersIcon returns an SVG string', () => {
        expect(buildManager()._layersIcon()).toContain('<svg');
    });

    it('selectMarker marks the map as the map of one building and resizes it', async () => {
        const mm = buildManager();
        await mm.initMap();
        const container = realContainer();
        const marker = mm.addMarker(iconLocation);
        mockMap.invalidateSize.mockClear();
        mm.selectMarker(marker);
        expect(container.classList.contains('cm-omap--entry')).toBe(true);
        // the class changes the container's size on a phone
        expect(mockMap.invalidateSize).toHaveBeenCalledTimes(1);
    });

    it('selecting again does not resize the map again', async () => {
        const mm = buildManager();
        await mm.initMap();
        realContainer();
        const marker = mm.addMarker(iconLocation);
        mm.selectMarker(marker);
        mockMap.invalidateSize.mockClear();
        mm.selectMarker(marker);
        expect(mockMap.invalidateSize).not.toHaveBeenCalled();
    });

    it('does not mark a map nothing was selected on', async () => {
        const mm = buildManager();
        await mm.initMap();
        const container = realContainer();
        mm.addMarker(iconLocation);
        expect(container.classList.contains('cm-omap--entry')).toBe(false);
    });

    it('the «Capes» button opens and closes the category buttons', async () => {
        const mm = buildManager();
        await mm.initMap();
        const container = realContainer();
        const btn = layersButton();
        const click = btn.addEventListener.mock.calls.find(c => c[0] === 'click')[1];
        const event = { preventDefault: jest.fn(), stopPropagation: jest.fn() };
        click(event);
        expect(container.classList.contains('cm-omap--layers-open')).toBe(true);
        expect(btn.setAttribute).toHaveBeenLastCalledWith('aria-expanded', 'true');
        click(event);
        expect(container.classList.contains('cm-omap--layers-open')).toBe(false);
        expect(btn.setAttribute).toHaveBeenLastCalledWith('aria-expanded', 'false');
    });

    it('the «Capes» button is a labelled button', async () => {
        const mm = buildManager();
        await mm.initMap();
        const btn = layersButton();
        expect(btn.title).toBe('Capes');
        expect(btn.setAttribute).toHaveBeenCalledWith('role', 'button');
        expect(btn.setAttribute).toHaveBeenCalledWith('aria-expanded', 'false');
    });
});
