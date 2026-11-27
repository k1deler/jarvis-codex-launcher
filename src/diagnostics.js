const readouts = [
  [1.3, 25.1, 13.7, 9.1, 0.86, "OPTICAL BUS", "SOURCE A · LINKED"],
  [16.1, 26.2, 11.0, 9.3, 1.7, "SYSTEM LOAD", "ARC 98% · IMU 74%"],
  [1.5, 52.0, 15.4, 11.2, 1.92, "CACHE / ALLOCATION", "BUFFER A · 52%"],
  [2.2, 65.1, 13.8, 7.5, 2.22, "OPTICAL PULSE", "CH 01 · 120 kHz"],
  [1.0, 74.4, 24.2, 7.5, 2.35, "DRIVE / COOLANT", "LOOP B · 32.2 °C"],
  [21.2, 84.8, 11.6, 10.1, 2.76, "I/O TOTALS", "LOCAL BUS 06"],
  [72.9, 12.4, 7.1, 13.2, 0.69, "SENSORS", "CORE · B01"],
  [88.4, 25.5, 10.4, 9.3, 1.33, "ARC COIL", "09 / 09"],
  [89.2, 36.6, 9.3, 12.4, 1.89, "VOLTAGE", "34.6 V NOMINAL"],
  [89.2, 51.3, 9.3, 11.0, 2.2, "VOICE ARRAY", "SYNC · 48 kHz"],
  [72.7, 63.0, 13.7, 10.9, 2.32, "INERTIAL BUFFER", "PHASE 0.12"],
  [88.0, 64.3, 10.5, 10.3, 2.49, "MEMORY", "13.4 GB LOCAL"],
  [90.0, 89.0, 8.3, 9.7, 2.78, "SECTOR", "072° E"],
];

export function ignitionReadouts(container) {
  return readouts.map(([x, y, width, height, start, heading, value]) => {
    const node = document.createElement("div");
    node.className = "diagnostic";
    Object.assign(node.style, {
      left: `${x}%`,
      top: `${y}%`,
      width: `${width}%`,
      height: `${height}%`,
      opacity: 0,
    });
    const title = document.createElement("b");
    title.textContent = heading;
    const detail = document.createElement("span");
    detail.textContent = value;
    node.append(title, detail, document.createElement("i"));
    container.append(node);
    return { node, start };
  });
}
