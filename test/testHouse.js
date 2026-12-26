const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { buildHouse, floorRank } = requireTs('../src/lib/health/house.ts', __filename);
const {
    findingsByDevice,
    linkCounts,
    lqiLevel,
    meshUplinks,
    pathToHub,
    signalLevel,
    signalText,
    usedRouters,
    zigbeeDeviceId,
} = requireTs('../src-admin/src/components/SystemHealth/house.ts', __filename);

const instance = (id, common = {}) => ({
    _id: `system.adapter.${id}`,
    type: 'instance',
    common: { name: id.split('.')[0], enabled: true, mode: 'daemon', version: '3.1.0', icon: 'icon.png', ...common },
    native: {},
});
const device = (id, name) => ({ _id: id, type: 'device', common: { name }, native: {} });
const state = (id, common) => ({
    _id: id,
    type: 'state',
    common: { type: 'number', read: true, write: false, ...common },
    native: {},
});
const room = (id, name, members = []) => ({ _id: id, type: 'enum', common: { name, members }, native: {} });

function objectsOf(list) {
    const objects = {};
    for (const obj of list) {
        objects[obj._id] = obj;
    }
    return objects;
}

describe('House of the system health', () => {
    const objects = objectsOf([
        instance('zigbee.0'),
        instance('shelly.0', { version: '10.0.0' }),
        instance('hue.0'),
        instance('javascript.0'),
        instance('victron-ble.0'),
        instance('wattcycle.0'),
        instance('sonos.0'),
        device('zigbee.0.00158d0001a2b3c4', 'Lamp living room'),
        state('zigbee.0.00158d0001a2b3c4.link_quality', { role: 'state', name: 'Link quality' }),
        state('zigbee.0.00158d0001a2b3c4.brightness', { role: 'level.dimmer', write: true }),
        device('zigbee.0.00158d0001a2b3c5', 'Window bedroom'),
        state('zigbee.0.00158d0001a2b3c5.link_quality', { role: 'value.lqi' }),
        state('zigbee.0.00158d0001a2b3c5.opened', { role: 'sensor.window', type: 'boolean' }),
        device('shelly.0.shellyplus1#a1', 'Plug kitchen'),
        state('shelly.0.shellyplus1#a1.rssi', { role: 'value.rssi', unit: 'dBm' }),
        state('shelly.0.shellyplus1#a1.Relay0.Switch', { role: 'switch', write: true, type: 'boolean' }),
        device('hue.0.Ceiling', 'Ceiling'),
        state('hue.0.Ceiling.reachable', { role: 'indicator.reachable', type: 'boolean' }),
        // a lamp behind a bridge tells only whether it is reachable: it has a radio too
        device('hue.0.Desk', 'Desk'),
        state('hue.0.Desk.reachable', { role: 'indicator.reachable', type: 'boolean' }),
        // Bluetooth: one with a signal, one that tells only whether it is reachable
        device('victron-ble.0.dc8bdeacd637', 'Charger'),
        state('victron-ble.0.dc8bdeacd637.rssi', { role: 'value', unit: 'dBm' }),
        device('wattcycle.0.batteries.Watt1', 'Battery'),
        state('wattcycle.0.batteries.Watt1.reachable', { role: 'indicator.reachable', type: 'boolean' }),
        // Shelly BLU through a Shelly gateway: Bluetooth, with the instance as its hub
        device('shelly.0.ble.94:b2:16:2b:2d:83', 'Buttons'),
        state('shelly.0.ble.94:b2:16:2b:2d:83.rssi', { role: 'value', unit: 'dBm' }),
        // a device of an adapter without a known radio and without a signal and a problem is not shown
        device('sonos.0.Kitchen', 'Speaker'),
        state('sonos.0.Kitchen.available', { role: 'indicator.reachable', type: 'boolean' }),
        // computed states are no devices
        device('javascript.0.virtual', 'Virtual'),
        state('javascript.0.virtual.rssi', { role: 'value.rssi' }),
        room('enum.rooms.upstairs', 'Upstairs'),
        room('enum.rooms.upstairs.bedroom', { en: 'Bedroom', de: 'Schlafzimmer' }, [
            'zigbee.0.00158d0001a2b3c5.opened',
        ]),
        room('enum.rooms.ground_floor', 'Ground floor', ['hue.0.Ceiling']),
        room('enum.rooms.ground_floor.living', 'Living room', ['zigbee.0.00158d0001a2b3c4']),
        room('enum.rooms.ground_floor.kitchen', 'Kitchen', ['shelly.0.shellyplus1#a1', 'system.adapter.zigbee.0']),
        room('enum.rooms.garage', 'Garage'),
    ]);

    it('puts the devices with a radio and those with a problem into their rooms, floors from the top', () => {
        const house = buildHouse(objects, [
            { check: 'unreachable', subject: 'hue.0.Ceiling' },
            // an adapter whose commands are not confirmed is no device
            { check: 'unconfirmed', subject: 'hue.0' },
        ]);
        assert.deepEqual(
            house.floors.map(floor => floor.id),
            ['enum.rooms.upstairs', 'enum.rooms.ground_floor'],
        );
        const rooms = Object.fromEntries(house.devices.map(d => [d.id, d.room]));
        assert.deepEqual(rooms, {
            'hue.0.Ceiling': 'enum.rooms.ground_floor',
            'hue.0.Desk': undefined,
            'shelly.0.ble.94:b2:16:2b:2d:83': undefined,
            'victron-ble.0.dc8bdeacd637': undefined,
            'wattcycle.0.batteries.Watt1': undefined,
            'shelly.0.shellyplus1#a1': 'enum.rooms.ground_floor.kitchen',
            'zigbee.0.00158d0001a2b3c4': 'enum.rooms.ground_floor.living',
            // a member below the device puts it into the room
            'zigbee.0.00158d0001a2b3c5': 'enum.rooms.upstairs.bedroom',
        });
        // only rooms with something in them
        assert.deepEqual(house.rooms.map(r => r.id).sort(), [
            'enum.rooms.ground_floor',
            'enum.rooms.ground_floor.kitchen',
            'enum.rooms.ground_floor.living',
            'enum.rooms.upstairs.bedroom',
        ]);
    });

    it('gives each device its protocol, hub, kind and best signal state', () => {
        const house = buildHouse(objects, []);
        const byId = Object.fromEntries(house.devices.map(d => [d.id, d]));
        assert.equal(byId['zigbee.0.00158d0001a2b3c4'].protocol, 'zigbee');
        assert.equal(byId['zigbee.0.00158d0001a2b3c4'].hub, 'zigbee.0');
        assert.equal(byId['zigbee.0.00158d0001a2b3c4'].kind, 'light');
        assert.equal(byId['zigbee.0.00158d0001a2b3c5'].kind, 'window');
        assert.equal(byId['zigbee.0.00158d0001a2b3c4'].signal, 'zigbee.0.00158d0001a2b3c4.link_quality');
        assert.equal(byId['shelly.0.shellyplus1#a1'].protocol, 'wlan');
        // all devices in the WLAN share one hub
        assert.equal(byId['shelly.0.shellyplus1#a1'].hub, 'wlan');
        assert.deepEqual(byId['shelly.0.shellyplus1#a1'].signalCommon, { role: 'value.rssi', unit: 'dBm' });
        assert.equal(byId['javascript.0.virtual'], undefined);
        assert.equal(byId['hue.0.Desk'].protocol, 'zigbee');
        assert.equal(byId['hue.0.Desk'].signal, undefined);
        assert.equal(byId['victron-ble.0.dc8bdeacd637'].protocol, 'bluetooth');
        assert.equal(byId['victron-ble.0.dc8bdeacd637'].signal, 'victron-ble.0.dc8bdeacd637.rssi');
        assert.equal(byId['wattcycle.0.batteries.Watt1'].protocol, 'bluetooth');
        assert.equal(byId['wattcycle.0.batteries.Watt1'].hub, 'wattcycle.0');
        assert.equal(byId['sonos.0.Kitchen'], undefined);
        assert.equal(byId['shelly.0.ble.94:b2:16:2b:2d:83'].protocol, 'bluetooth');
        assert.equal(byId['shelly.0.ble.94:b2:16:2b:2d:83'].hub, 'shelly.0');
        const hubs = Object.fromEntries(house.hubs.map(h => [h.id, h]));
        assert.equal(hubs['zigbee.0'].room, 'enum.rooms.ground_floor.kitchen');
        assert.equal(hubs['zigbee.0'].icon, 'adapter/zigbee/icon.png');
        assert.equal(hubs['zigbee.0'].version, '3.1.0');
        assert.equal(hubs.wlan.adapter, '');
        assert.equal(hubs.wlan.icon, undefined);
    });

    it('guesses the room of a device in no room from the aliases in rooms that point to it', () => {
        const alias = (id, target) =>
            state(id, { role: 'switch', type: 'boolean', write: true, alias: { id: target } });
        const channel = id => ({ _id: id, type: 'channel', common: { name: id.split('.').pop() }, native: {} });
        const house = buildHouse(
            objectsOf([
                instance('shelly.0'),
                device('shelly.0.plug', 'Plug'),
                state('shelly.0.plug.rssi', { role: 'value.rssi' }),
                state('shelly.0.plug.Relay0.Switch', { role: 'switch', type: 'boolean', write: true }),
                // one controller drives lights in two rooms: the room with more aliases wins
                device('shelly.0.rgbw', 'RGBW'),
                state('shelly.0.rgbw.rssi', { role: 'value.rssi' }),
                state('shelly.0.rgbw.Light0.Switch', { role: 'switch', type: 'boolean', write: true }),
                state('shelly.0.rgbw.Light1.Switch', { role: 'switch', type: 'boolean', write: true }),
                state('shelly.0.rgbw.Light2.Switch', { role: 'switch', type: 'boolean', write: true }),
                // a device in a room keeps it, whatever its aliases say
                device('shelly.0.pump', 'Pump'),
                state('shelly.0.pump.rssi', { role: 'value.rssi' }),
                state('shelly.0.pump.Relay0.Switch', { role: 'switch', type: 'boolean', write: true }),
                channel('alias.0.Kitchen.Light'),
                alias('alias.0.Kitchen.Light.SET', 'shelly.0.plug.Relay0.Switch'),
                channel('alias.0.Salon.Left'),
                state('alias.0.Salon.Left.SET', {
                    role: 'switch',
                    type: 'boolean',
                    alias: { id: { read: 'shelly.0.rgbw.Light0.Switch', write: 'shelly.0.rgbw.Light0.Switch' } },
                }),
                channel('alias.0.Salon.Right'),
                alias('alias.0.Salon.Right.SET', 'shelly.0.rgbw.Light1.Switch'),
                channel('alias.0.Cockpit.Lamp'),
                alias('alias.0.Cockpit.Lamp.SET', 'shelly.0.rgbw.Light2.Switch'),
                alias('alias.0.Cockpit.Pump', 'shelly.0.pump.Relay0.Switch'),
                room('enum.rooms.kitchen', 'Kitchen', ['alias.0.Kitchen.Light']),
                room('enum.rooms.salon', 'Salon', ['alias.0.Salon.Left', 'alias.0.Salon.Right']),
                room('enum.rooms.cockpit', 'Cockpit', ['alias.0.Cockpit.Lamp', 'alias.0.Cockpit.Pump']),
                room('enum.rooms.engine', 'Engine room', ['shelly.0.pump']),
            ]),
        );
        const byId = Object.fromEntries(house.devices.map(d => [d.id, d]));
        assert.equal(byId['shelly.0.plug'].room, 'enum.rooms.kitchen');
        assert.equal(byId['shelly.0.plug'].roomFrom, 'alias.0.Kitchen.Light');
        assert.equal(byId['shelly.0.rgbw'].room, 'enum.rooms.salon');
        assert.equal(byId['shelly.0.rgbw'].roomFrom, 'alias.0.Salon.Left');
        assert.equal(byId['shelly.0.pump'].room, 'enum.rooms.engine');
        assert.equal(byId['shelly.0.pump'].roomFrom, undefined);
    });

    it('knows the floors by their usual names, and the rooms on no floor come last', () => {
        assert.equal(floorRank('enum.rooms.og', 'OG'), 30);
        assert.equal(floorRank('enum.rooms.x', { en: 'Basement', de: 'Keller' }), 70);
        assert.equal(floorRank('enum.rooms.dg', ''), 10);
        assert.equal(floorRank('enum.rooms.wing', 'East wing'), 40);
        const house = buildHouse(
            objectsOf([
                instance('shelly.0'),
                device('shelly.0.a', 'A'),
                state('shelly.0.a.rssi', { role: 'value.rssi' }),
                device('shelly.0.b', 'B'),
                state('shelly.0.b.rssi', { role: 'value.rssi' }),
                room('enum.rooms.cellar', 'Keller', ['shelly.0.a']),
                room('enum.rooms.office', 'Office', ['shelly.0.b']),
            ]),
        );
        assert.deepEqual(
            house.floors.map(f => f.id),
            ['enum.rooms.cellar', ''],
        );
        assert.deepEqual(
            house.rooms.map(r => [r.id, r.floor]),
            [
                ['enum.rooms.cellar', 'enum.rooms.cellar'],
                ['enum.rooms.office', ''],
            ],
        );
    });

    it('rates the signals with the scales of the deep check', () => {
        assert.equal(signalLevel('x.rssi', { unit: 'dBm' }, -55), 'strong');
        assert.equal(signalLevel('x.rssi', {}, -70), 'okay');
        assert.equal(signalLevel('x.rssi', {}, -80), 'weak');
        assert.equal(signalLevel('x.rssi', {}, -85), 'bad');
        // a code for "no value"
        assert.equal(signalLevel('x.rssi', {}, -128), 'unknown');
        assert.equal(signalLevel('x.rssi', {}, 0), 'unknown');
        assert.equal(signalLevel('x.link_quality', {}, 200), 'strong');
        assert.equal(signalLevel('x.link_quality', {}, 25), 'bad');
        assert.equal(signalLevel('x.signal', { unit: '%' }, 50), 'okay');
        assert.equal(signalLevel('x.signal', {}, 50), 'unknown');
        assert.equal(lqiLevel(90), 'okay');
        assert.equal(lqiLevel('undefined'), 'unknown');
        assert.equal(signalText('x.rssi', {}, -71.4), '-71 dBm');
        assert.equal(signalText('x.lqi', {}, 80), 'LQI 80');
        assert.equal(signalText('x.signal', { unit: '%' }, 35), '35 %');
    });

    it('counts a too weak signal also as weak, as the list of findings reports only the too weak ones', () => {
        // -80 dBm is weak, -88 dBm too weak: only the second is reported in the list of findings
        const levels = [-60, -80, -88, -95].map(value => signalLevel('zigbee.0.a.rssi', { role: 'value.rssi' }, value));
        assert.deepEqual(levels, ['strong', 'weak', 'bad', 'bad']);
        assert.deepEqual(
            linkCounts(6, [
                ...levels.map(level => ({ level, unreachable: false })),
                // not reached counts as that, not as weak
                { level: 'bad', unreachable: true },
                { level: 'unknown', unreachable: false },
            ]),
            { all: 6, weak: 3, tooWeak: 2, unreachable: 1 },
        );
    });

    it('finds the way of each device through the Zigbee mesh', () => {
        const zid = ieee => zigbeeDeviceId('zigbee.0', ieee);
        assert.equal(zid('0x00158D0001A2B3C4'), 'zigbee.0.00158d0001a2b3c4');
        const coordinator = '0x00124b0000000001';
        const routerA = '0x000000000000000a';
        const routerB = '0x000000000000000b';
        const endDevice = '0x00000000000000e1';
        const known = new Set([zid(routerA), zid(routerB), zid(endDevice)]);
        const entries = [
            // the coordinator sees both routers
            { parent: coordinator, ieeeAddr: routerA, lqi: 200, relationship: 2, depth: 1 },
            { parent: coordinator, ieeeAddr: routerB, lqi: 40, relationship: 2, depth: 2 },
            // router A sees the coordinator and router B
            { parent: routerA, ieeeAddr: coordinator, lqi: 190, relationship: 0, depth: 0 },
            { parent: routerA, ieeeAddr: routerB, lqi: 150, relationship: 2, depth: 2 },
            // router B has the end device as its child
            { parent: routerB, ieeeAddr: routerA, lqi: 140, relationship: 2, depth: 1 },
            { parent: routerB, ieeeAddr: endDevice, lqi: 60, relationship: 1, depth: 3 },
            // a router that did not answer
            { parent: 'undefined', ieeeAddr: '0x0000000000000099', lqi: 'undefined', relationship: 0, depth: 0 },
        ];
        const uplinks = meshUplinks('zigbee.0', entries, known);
        assert.deepEqual(uplinks.get(zid(endDevice)), { to: zid(routerB), lqi: 60 });
        assert.deepEqual(uplinks.get(zid(routerA)), { to: 'zigbee.0', lqi: 200 });
        // router B reaches the coordinator directly: nearer than through router A, though the link is weaker
        assert.equal(uplinks.get(zid(routerB)).to, 'zigbee.0');
        assert.deepEqual([...usedRouters(uplinks, new Set(['zigbee.0']))], [zid(routerB)]);
        assert.deepEqual(pathToHub(zid(endDevice), uplinks, 'zigbee.0'), [zid(routerB), 'zigbee.0']);
    });

    it('stops on a loop of routers', () => {
        const uplinks = new Map([
            ['a', { to: 'b', lqi: 10 }],
            ['b', { to: 'a', lqi: 10 }],
        ]);
        assert.deepEqual(pathToHub('a', uplinks, 'hub'), ['b']);
    });

    it('gives each device its findings, also those about a state below it', () => {
        const byDevice = findingsByDevice(
            [
                { check: 'unreachable', subject: 'ping.0.host1' },
                { check: 'lowBattery', subject: 'zigbee.0.a' },
                { check: 'unconfirmed', subject: 'zigbee.0.a.b' },
                { check: 'instanceStopped', subject: 'zigbee.0.a' },
            ],
            ['zigbee.0.a', 'ping.0'],
        );
        assert.deepEqual(
            byDevice.get('zigbee.0.a').map(f => f.check),
            ['lowBattery', 'unconfirmed'],
        );
        assert.deepEqual(
            byDevice.get('ping.0').map(f => f.check),
            ['unreachable'],
        );
    });
});
