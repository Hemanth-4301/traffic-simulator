import { useEffect, useRef, useState, useCallback } from "react";
import "./TrafficSimulation.css";

const TrafficSimulation = () => {
  const canvasRef = useRef(null);
  const animationFrameRef = useRef(null);
  const imagesRef = useRef({});
  const imagesLoadedRef = useRef(false);

  // State management
  const [timeElapsed, setTimeElapsed] = useState(0);
  const [totalCarbonEmission, setTotalCarbonEmission] = useState(0);
  const [roadEmissions, setRoadEmissions] = useState({
    right: 0,
    down: 0,
    left: 0,
    up: 0,
  });
  const [emergencyMode, setEmergencyMode] = useState(false);
  const [emergencyDirection, setEmergencyDirection] = useState(null);

  // Refs for simulation state (to avoid re-renders)
  const stateRef = useRef({
    vehicles: {
      right: { 0: [], 1: [], 2: [], 3: [], crossed: 0 },
      down: { 0: [], 1: [], 2: [], 3: [], crossed: 0 },
      left: { 0: [], 1: [], 2: [], 3: [], crossed: 0 },
      up: { 0: [], 1: [], 2: [], 3: [], crossed: 0 },
    },
    signals: [],
    currentGreen: 0,
    nextGreen: 1,
    currentYellow: 0,
    emergencyMode: false,
    emergencyDirection: null,
    emergencyVehicle: null,
    emergencyCooldown: 0,
    emergencyCountThisCycle: 0,
    maxEmergencyPerCycle: 2,
    cycleStartSignal: 0,
    savedGreen: null, // Save the previous green signal before emergency
    savedYellow: null, // Save the yellow state
    savedGreenTime: null, // Save remaining green time
    savedYellowTime: null, // Save remaining yellow time
    totalCarbonEmission: 0,
    roadEmissions: { right: 0, down: 0, left: 0, up: 0 },
    totalWaitingTime: 0,
    totalVehicles: 0,
    vehicleCount: [0, 0, 0, 0],
    lastUpdateTime: Date.now(),
    lastSecondTime: Date.now(),
    spawnAttemptCounter: 0,
  });

  // Constants - VERY LARGE UI for maximum visibility
  const CANVAS_WIDTH = 2400; // Increased from 1920 for MUCH larger display (25% bigger)
  const CANVAS_HEIGHT = 1350; // Increased from 1080 for MUCH larger display (25% bigger)
  const DEFAULT_GREEN = 20; // 20 seconds for each road
  const DEFAULT_YELLOW = 5;
  const DEFAULT_RED = 150;
  const NO_OF_SIGNALS = 4;

  // Vehicle speeds - REDUCED for more realistic movement
  const speeds = {
    car: 1.5, // Reduced from 2.25
    bus: 1.2, // Reduced from 1.8
    truck: 1.2, // Reduced from 1.8
    rickshaw: 1.3, // Reduced from 2.0
    bike: 1.8, // Reduced from 2.5
    ambulance: 2.5, // Reduced from 3.5 but still faster than others
  };

  // Carbon emission values (per second in micrograms)
  const carbonValue = {
    car: 0.8,
    bus: 1.2,
    truck: 1.3,
    rickshaw: 0.9,
    bike: 0.3,
    ambulance: 1.0,
  };

  // Stop lines and coordinates - Scaled up 25% for VERY LARGE 2400x1350 canvas
  const stopLines = { right: 1013, down: 519, left: 1375, up: 865 };
  const defaultStop = { right: 1000, down: 506, left: 1388, up: 878 };

  // Starting positions for lanes (0=bike, 1-2=regular, 3=emergency) - ALL TRAFFIC ON LEFT SIDE OF THEIR ROAD
  const startX = {
    right: [0, 0, 0, 0],
    down: [1231, 1250, 1275, 1288], // Left side of down road = closer to center (smaller x)
    left: [2400, 2400, 2400, 2400],
    up: [1210, 1188, 1169, 1150], // Lane 3 (ambulance) now at x=1150 (leftmost)
  };

  const startY = {
    right: [656, 635, 610, 588], // Lane 3 (ambulance) now at y=588 (leftmost/uppermost)
    down: [0, 0, 0, 0],
    left: [744, 725, 700, 681], // Left side of left road = closer to center (larger y values)
    up: [1350, 1350, 1350, 1350],
  };

  // Signal coordinates - Scaled up 25% for VERY LARGE 2400x1350 canvas
  const signalCoords = [
    { x: 900, y: 363 }, // Right signal
    { x: 1375, y: 363 }, // Down signal
    { x: 1375, y: 863 }, // Left signal
    { x: 900, y: 863 }, // Up signal
  ];

  // Load vehicle images
  const loadImages = useCallback(() => {
    const directions = ["right", "down", "left", "up"];
    const vehicleTypes = [
      "car",
      "bus",
      "truck",
      "rickshaw",
      "bike",
      "ambulance",
    ];
    let loadedCount = 0;
    const totalImages = directions.length * vehicleTypes.length;

    directions.forEach((direction) => {
      imagesRef.current[direction] = {};
      vehicleTypes.forEach((type) => {
        const img = new Image();
        img.src = `/images/${direction}/${type}.png`;
        img.onload = () => {
          loadedCount++;
          if (loadedCount === totalImages) {
            imagesLoadedRef.current = true;
            console.log("All vehicle images loaded!");
          }
        };
        img.onerror = () => {
          console.error(
            `Failed to load image: /images/${direction}/${type}.png`
          );
          loadedCount++;
          if (loadedCount === totalImages) {
            imagesLoadedRef.current = true;
          }
        };
        imagesRef.current[direction][type] = img;
      });
    });
  }, []);

  // Vehicle class
  class Vehicle {
    constructor(lane, vehicleClass, direction, willTurn, isEmergency = false) {
      this.lane = lane;
      this.vehicleClass = vehicleClass;
      this.speed = speeds[vehicleClass];
      this.direction = direction;
      this.x = startX[direction][lane];
      this.y = startY[direction][lane];
      this.crossed = 0;
      this.willTurn = willTurn;
      this.turned = 0;
      this.rotateAngle = 0;
      this.waitingTime = 0;
      this.isEmergency = isEmergency;
      this.isOn = 1;

      // Get image dimensions - scale ambulance to match other vehicles
      const img = imagesRef.current[direction]?.[vehicleClass];
      if (img && img.complete) {
        if (isEmergency) {
          // Scale ambulance to 40% to match other vehicle sizes better
          this.width = Math.floor(img.width * 0.4);
          this.height = Math.floor(img.height * 0.4);
        } else {
          this.width = img.width;
          this.height = img.height;
        }
      } else {
        // Default dimensions if image not loaded
        if (vehicleClass === "car" || vehicleClass === "ambulance") {
          this.width = isEmergency ? 24 : 40;
          this.height = isEmergency ? 14 : 25;
        } else if (vehicleClass === "bike") {
          this.width = 20;
          this.height = 20;
        } else if (vehicleClass === "bus" || vehicleClass === "truck") {
          this.width = 60;
          this.height = 28;
        } else if (vehicleClass === "rickshaw") {
          this.width = 30;
          this.height = 22;
        }
      }

      // Calculate stop position
      this.calculateStop(direction, lane);
    }

    calculateStop(direction, lane) {
      const vehicles = stateRef.current.vehicles[direction][lane];
      const index = vehicles.length;
      const gap = 40; // INCREASED gap more to prevent overlap completely

      if (direction === "right") {
        if (index > 0 && vehicles[index - 1].crossed === 0) {
          this.stop =
            vehicles[index - 1].stop - vehicles[index - 1].width - gap;
        } else {
          this.stop = defaultStop[direction];
        }
      } else if (direction === "left") {
        if (index > 0 && vehicles[index - 1].crossed === 0) {
          this.stop =
            vehicles[index - 1].stop + vehicles[index - 1].width + gap;
        } else {
          this.stop = defaultStop[direction];
        }
      } else if (direction === "down") {
        if (index > 0 && vehicles[index - 1].crossed === 0) {
          this.stop =
            vehicles[index - 1].stop - vehicles[index - 1].height - gap;
        } else {
          this.stop = defaultStop[direction];
        }
      } else if (direction === "up") {
        if (index > 0 && vehicles[index - 1].crossed === 0) {
          this.stop =
            vehicles[index - 1].stop + vehicles[index - 1].height + gap;
        } else {
          this.stop = defaultStop[direction];
        }
      }
    }

    move() {
      const state = stateRef.current;
      const vehicles = state.vehicles[this.direction][this.lane];
      const index = vehicles.indexOf(this);
      const currentGreen = state.currentGreen;
      const currentYellow = state.currentYellow;
      const directionNumber = ["right", "down", "left", "up"].indexOf(
        this.direction
      );
      const safeGap = 40; // INCREASED more to prevent overlap completely

      // Emergency vehicle logic - triggers green signal and always moves
      if (this.isEmergency) {
        // Make emergency direction green - SAVE PREVIOUS STATE
        if (!state.emergencyMode) {
          // Save the current signal state before emergency
          state.savedGreen = state.currentGreen;
          state.savedYellow = state.currentYellow;
          state.savedGreenTime = state.signals[state.currentGreen].green;
          state.savedYellowTime = state.signals[state.currentGreen].yellow;

          state.emergencyMode = true;
          state.emergencyDirection = this.direction;

          // Switch to ambulance direction immediately
          state.currentGreen = directionNumber;
          state.currentYellow = 0;

          // Reset all signals for emergency
          for (let i = 0; i < 4; i++) {
            if (i === directionNumber) {
              state.signals[i].green = DEFAULT_GREEN;
              state.signals[i].yellow = DEFAULT_YELLOW;
              state.signals[i].red = 0;
            } else {
              state.signals[i].green = 0;
              state.signals[i].yellow = 0;
              state.signals[i].red = DEFAULT_GREEN + DEFAULT_YELLOW;
            }
          }

          setEmergencyMode(true);
          setEmergencyDirection(this.direction);
          console.log(
            `🚨 Emergency mode activated for ${this.direction} direction - Saved previous: Signal ${state.savedGreen}, Green: ${state.savedGreenTime}s, Yellow: ${state.savedYellowTime}s`
          );
        }

        if (this.crossed === 0) {
          if (
            (this.direction === "right" &&
              this.x + this.width > stopLines[this.direction]) ||
            (this.direction === "down" &&
              this.y + this.height > stopLines[this.direction]) ||
            (this.direction === "left" && this.x < stopLines[this.direction]) ||
            (this.direction === "up" && this.y < stopLines[this.direction])
          ) {
            this.crossed = 1;
            state.vehicles[this.direction].crossed += 1;
            console.log(
              `🚑 Ambulance crossed the intersection - Emergency timer continues`
            );

            // NOTE: Emergency mode will end after 20s timer expires in updateSignals()
            // We don't end it here anymore - let the timer control it
          }
        }

        // Move ambulance with collision avoidance
        if (this.direction === "right") {
          if (
            index === 0 ||
            this.x + this.width + safeGap < vehicles[index - 1].x ||
            vehicles[index - 1].crossed === 1
          ) {
            this.x += this.speed;
            const emission = carbonValue[this.vehicleClass];
            state.totalCarbonEmission += emission;
            state.roadEmissions[this.direction] += emission;
          }
        } else if (this.direction === "down") {
          if (
            index === 0 ||
            this.y + this.height + safeGap < vehicles[index - 1].y ||
            vehicles[index - 1].crossed === 1
          ) {
            this.y += this.speed;
            const emission = carbonValue[this.vehicleClass];
            state.totalCarbonEmission += emission;
            state.roadEmissions[this.direction] += emission;
          }
        } else if (this.direction === "left") {
          if (
            index === 0 ||
            this.x - safeGap >
              vehicles[index - 1].x + vehicles[index - 1].width ||
            vehicles[index - 1].crossed === 1
          ) {
            this.x -= this.speed;
            const emission = carbonValue[this.vehicleClass];
            state.totalCarbonEmission += emission;
            state.roadEmissions[this.direction] += emission;
          }
        } else if (this.direction === "up") {
          if (
            index === 0 ||
            this.y - safeGap >
              vehicles[index - 1].y + vehicles[index - 1].height ||
            vehicles[index - 1].crossed === 1
          ) {
            this.y -= this.speed;
            const emission = carbonValue[this.vehicleClass];
            state.totalCarbonEmission += emission;
            state.roadEmissions[this.direction] += emission;
          }
        }
        return;
      }

      // Regular vehicle logic with better collision detection
      const canMove =
        (this.direction === "right" &&
          (this.x + this.width <= this.stop ||
            this.crossed === 1 ||
            (currentGreen === directionNumber && currentYellow === 0))) ||
        (this.direction === "down" &&
          (this.y + this.height <= this.stop ||
            this.crossed === 1 ||
            (currentGreen === directionNumber && currentYellow === 0))) ||
        (this.direction === "left" &&
          (this.x >= this.stop ||
            this.crossed === 1 ||
            (currentGreen === directionNumber && currentYellow === 0))) ||
        (this.direction === "up" &&
          (this.y >= this.stop ||
            this.crossed === 1 ||
            (currentGreen === directionNumber && currentYellow === 0)));

      const hasGap =
        index === 0 ||
        (this.direction === "right" &&
          (this.x + this.width + safeGap < vehicles[index - 1].x ||
            vehicles[index - 1].crossed === 1)) ||
        (this.direction === "down" &&
          (this.y + this.height + safeGap < vehicles[index - 1].y ||
            vehicles[index - 1].crossed === 1)) ||
        (this.direction === "left" &&
          (this.x - safeGap >
            vehicles[index - 1].x + vehicles[index - 1].width ||
            vehicles[index - 1].crossed === 1)) ||
        (this.direction === "up" &&
          (this.y - safeGap >
            vehicles[index - 1].y + vehicles[index - 1].height ||
            vehicles[index - 1].crossed === 1));

      if (canMove && hasGap) {
        const emission = carbonValue[this.vehicleClass];
        state.totalCarbonEmission += emission;
        state.roadEmissions[this.direction] += emission;

        if (this.direction === "right") {
          this.x += this.speed;
          if (
            this.crossed === 0 &&
            this.x + this.width > stopLines[this.direction]
          ) {
            this.crossed = 1;
            state.vehicles[this.direction].crossed += 1;
          }
        } else if (this.direction === "down") {
          this.y += this.speed;
          if (
            this.crossed === 0 &&
            this.y + this.height > stopLines[this.direction]
          ) {
            this.crossed = 1;
            state.vehicles[this.direction].crossed += 1;
          }
        } else if (this.direction === "left") {
          this.x -= this.speed;
          if (this.crossed === 0 && this.x < stopLines[this.direction]) {
            this.crossed = 1;
            state.vehicles[this.direction].crossed += 1;
          }
        } else if (this.direction === "up") {
          this.y -= this.speed;
          if (this.crossed === 0 && this.y < stopLines[this.direction]) {
            this.crossed = 1;
            state.vehicles[this.direction].crossed += 1;
          }
        }
      } else if (!canMove && !this.crossed) {
        // Vehicle stopped - random engine on/off
        if (this.isOn === 1) {
          this.isOn = Math.random() > 0.5 ? 1 : 0;
          const emission = carbonValue[this.vehicleClass] * this.isOn;
          state.totalCarbonEmission += emission;
          state.roadEmissions[this.direction] += emission;
        }
      }
    }

    draw(ctx) {
      if (!imagesLoadedRef.current) return;

      const img = imagesRef.current[this.direction]?.[this.vehicleClass];
      if (img && img.complete) {
        ctx.save();

        // Draw the vehicle image
        if (this.isEmergency) {
          // Scale ambulance to 40% size to match other vehicles
          const scaledWidth = Math.floor(img.width * 0.4);
          const scaledHeight = Math.floor(img.height * 0.4);
          ctx.drawImage(img, this.x, this.y, scaledWidth, scaledHeight);
        } else {
          ctx.drawImage(img, this.x, this.y);
        }

        ctx.restore();
      }
    }
  }

  // Initialize signals
  const initializeSignals = useCallback(() => {
    const signals = [];
    for (let i = 0; i < NO_OF_SIGNALS; i++) {
      signals.push({
        red: i === 0 ? 0 : DEFAULT_RED,
        yellow: DEFAULT_YELLOW,
        green: i === 0 ? DEFAULT_GREEN : 0,
        totalGreenTime: 0,
      });
    }
    stateRef.current.signals = signals;
  }, []);

  // Generate vehicles
  const generateVehicle = useCallback(() => {
    const state = stateRef.current;
    state.spawnAttemptCounter += 1;

    let vehicleType = Math.floor(Math.random() * 5); // 0-4 for regular vehicles
    let isEmergency = false;
    let laneNumber;

    // Emergency vehicle spawning logic
    const forceAmbulance =
      state.spawnAttemptCounter >= 30 &&
      !state.emergencyMode &&
      state.emergencyCooldown <= 0 &&
      state.emergencyCountThisCycle < state.maxEmergencyPerCycle;

    let spawnProbability = 70;
    if (
      state.currentGreen >= 2 &&
      state.emergencyCountThisCycle < state.maxEmergencyPerCycle
    ) {
      spawnProbability = 90;
    }

    if (
      forceAmbulance ||
      (!state.emergencyMode &&
        state.emergencyCooldown <= 0 &&
        state.emergencyCountThisCycle < state.maxEmergencyPerCycle &&
        Math.random() * 100 <= spawnProbability)
    ) {
      vehicleType = 5; // ambulance
      isEmergency = true;
      laneNumber = 3; // Emergency lane
      state.emergencyCountThisCycle += 1;
      state.spawnAttemptCounter = 0;
      console.log(
        `🚑 Ambulance #${state.emergencyCountThisCycle}/${
          state.maxEmergencyPerCycle
        } spawning (Signal ${state.currentGreen + 1})`
      );

      // Activate emergency mode
      state.emergencyMode = true;
      setEmergencyMode(true);
    } else if (vehicleType === 4) {
      laneNumber = 0; // Bikes
    } else {
      laneNumber = Math.floor(Math.random() * 2) + 1; // Lanes 1-2
    }

    const willTurn =
      laneNumber === 2 && !isEmergency && Math.random() > 0.4 ? 1 : 0;

    // Determine direction
    const rand = Math.random();
    let direction;
    if (rand < 0.4) direction = "right";
    else if (rand < 0.8) direction = "down";
    else if (rand < 0.9) direction = "left";
    else direction = "up";

    const vehicleClasses = [
      "car",
      "bus",
      "truck",
      "rickshaw",
      "bike",
      "ambulance",
    ];
    const vehicleClass = vehicleClasses[vehicleType];

    const vehicle = new Vehicle(
      laneNumber,
      vehicleClass,
      direction,
      willTurn,
      isEmergency
    );

    if (isEmergency) {
      state.emergencyVehicle = vehicle;
      state.emergencyDirection = direction;
      setEmergencyDirection(direction);
    }

    state.vehicles[direction][laneNumber].push(vehicle);
  }, []);

  // Update signals
  const updateSignals = useCallback(() => {
    const state = stateRef.current;
    const signals = state.signals;
    const currentGreen = state.currentGreen;
    const currentYellow = state.currentYellow;

    // Emergency mode: still update timers but keep emergency direction green
    if (state.emergencyMode) {
      const emergencyDirIndex = ["right", "down", "left", "up"].indexOf(
        state.emergencyDirection
      );

      // Update emergency signal timer
      if (state.currentYellow === 0) {
        // Green phase
        if (signals[emergencyDirIndex].green > 0) {
          signals[emergencyDirIndex].green -= 1;
        } else {
          // Green time finished, switch to yellow
          state.currentYellow = 1;
          console.log(`🚨 Emergency green expired, switching to yellow`);
        }
      } else {
        // Yellow phase
        if (signals[emergencyDirIndex].yellow > 0) {
          signals[emergencyDirIndex].yellow -= 1;
        } else {
          // EMERGENCY ENDS AFTER 20s + 5s = 25s total
          console.log(`⏱️ Emergency timer expired - Ending emergency mode`);

          state.emergencyMode = false;
          state.emergencyDirection = null;
          state.emergencyVehicle = null;
          state.emergencyCooldown = 20;

          // Restore the previous green signal with remaining time
          if (state.savedGreen !== null) {
            state.currentGreen = state.savedGreen;
            state.currentYellow = state.savedYellow;

            // Restore signal timers
            signals[state.savedGreen].green =
              state.savedGreenTime || DEFAULT_GREEN;
            signals[state.savedGreen].yellow =
              state.savedYellowTime || DEFAULT_YELLOW;
            signals[state.savedGreen].red = 0;

            // Reset other signals properly
            for (let i = 0; i < NO_OF_SIGNALS; i++) {
              if (i !== state.savedGreen) {
                signals[i].green = DEFAULT_GREEN;
                signals[i].yellow = DEFAULT_YELLOW;
                signals[i].red = DEFAULT_RED;
              }
            }

            console.log(
              `✅ Emergency ended by timer - Restored green signal to: ${state.savedGreen} with ${state.savedGreenTime}s remaining`
            );

            state.savedGreen = null;
            state.savedYellow = null;
            state.savedGreenTime = null;
            state.savedYellowTime = null;
          } else {
            // No saved state, move to next signal
            state.currentYellow = 0;
            state.currentGreen = (emergencyDirIndex + 1) % NO_OF_SIGNALS;
            state.nextGreen = (state.currentGreen + 1) % NO_OF_SIGNALS;

            for (let i = 0; i < NO_OF_SIGNALS; i++) {
              signals[i].green = DEFAULT_GREEN;
              signals[i].yellow = DEFAULT_YELLOW;
              signals[i].red = i === state.currentGreen ? 0 : DEFAULT_RED;
            }
          }

          setEmergencyMode(false);
          setEmergencyDirection(null);
        }
      }

      // Keep other signals red
      for (let i = 0; i < NO_OF_SIGNALS; i++) {
        if (i !== emergencyDirIndex && signals[i].red > 0) {
          signals[i].red -= 1;
        }
      }
      return;
    }

    // Normal signal cycle
    for (let i = 0; i < NO_OF_SIGNALS; i++) {
      if (i === currentGreen) {
        if (currentYellow === 0) {
          if (signals[i].green > 0) {
            signals[i].green -= 1;
            signals[i].totalGreenTime += 1;
          } else {
            // Switch to yellow
            state.currentYellow = 1;
          }
        } else {
          if (signals[i].yellow > 0) {
            signals[i].yellow -= 1;
          } else {
            // Switch to next signal
            state.currentYellow = 0;
            signals[i].green = DEFAULT_GREEN;
            signals[i].yellow = DEFAULT_YELLOW;
            signals[i].red = DEFAULT_RED;

            state.currentGreen = (currentGreen + 1) % NO_OF_SIGNALS;
            state.nextGreen = (state.currentGreen + 1) % NO_OF_SIGNALS;

            signals[state.nextGreen].red =
              signals[state.currentGreen].yellow +
              signals[state.currentGreen].green;

            // Check for new cycle
            if (state.currentGreen === state.cycleStartSignal) {
              if (state.emergencyCountThisCycle > 0) {
                console.log(
                  `🔄 Traffic cycle completed - Ambulances spawned: ${state.emergencyCountThisCycle}/${state.maxEmergencyPerCycle}`
                );
              }
              state.emergencyCountThisCycle = 0;
              console.log(
                `🔄 New traffic cycle started (Signal ${
                  state.currentGreen + 1
                }) - Target: ${state.maxEmergencyPerCycle} ambulances`
              );
            }
          }
        }
      } else {
        if (signals[i].red > 0) {
          signals[i].red -= 1;
        }
      }
    }

    // Decrease cooldown
    if (state.emergencyCooldown > 0) {
      state.emergencyCooldown -= 1;
    }
  }, []);

  // Draw intersection
  const drawIntersection = useCallback((ctx) => {
    // Clear canvas with grass/environment
    ctx.fillStyle = "#2d5016";
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Draw buildings in grass areas
    const drawBuilding = (x, y, width, height, wallColor, roofColor) => {
      // Main building wall
      ctx.fillStyle = wallColor;
      ctx.fillRect(x, y + height * 0.3, width, height * 0.7);
      ctx.strokeStyle = "#1a1a1a";
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y + height * 0.3, width, height * 0.7);
      
      // Triangular roof
      ctx.fillStyle = roofColor;
      ctx.beginPath();
      ctx.moveTo(x - 10, y + height * 0.3);
      ctx.lineTo(x + width / 2, y);
      ctx.lineTo(x + width + 10, y + height * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#1a1a1a";
      ctx.lineWidth = 3;
      ctx.stroke();
      
      // Chimney
      ctx.fillStyle = "#8B4513";
      ctx.fillRect(x + width * 0.7, y + height * 0.15, width * 0.12, height * 0.25);
      ctx.strokeStyle = "#1a1a1a";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + width * 0.7, y + height * 0.15, width * 0.12, height * 0.25);
      
      // Windows with frames
      ctx.fillStyle = "#87CEEB";
      const windowSize = 16;
      const windowSpacing = 35;
      const windowsPerRow = Math.floor(width / windowSpacing);
      const startX = x + (width - windowsPerRow * windowSpacing) / 2 + 10;
      
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < windowsPerRow; col++) {
          const wx = startX + col * windowSpacing;
          const wy = y + height * 0.4 + row * 35;
          
          // Window frame
          ctx.fillStyle = "#fff";
          ctx.fillRect(wx - 2, wy - 2, windowSize + 4, windowSize + 4);
          
          // Window glass with reflection
          const gradient = ctx.createLinearGradient(wx, wy, wx + windowSize, wy + windowSize);
          gradient.addColorStop(0, "#87CEEB");
          gradient.addColorStop(0.5, "#B0E0E6");
          gradient.addColorStop(1, "#4682B4");
          ctx.fillStyle = gradient;
          ctx.fillRect(wx, wy, windowSize, windowSize);
          
          // Window cross
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(wx + windowSize / 2, wy);
          ctx.lineTo(wx + windowSize / 2, wy + windowSize);
          ctx.moveTo(wx, wy + windowSize / 2);
          ctx.lineTo(wx + windowSize, wy + windowSize / 2);
          ctx.stroke();
        }
      }
      
      // Door
      const doorWidth = width * 0.2;
      const doorHeight = height * 0.35;
      const doorX = x + width * 0.15;
      const doorY = y + height - doorHeight;
      
      // Door frame
      ctx.fillStyle = "#654321";
      ctx.fillRect(doorX - 3, doorY - 3, doorWidth + 6, doorHeight + 3);
      
      // Door
      const doorGradient = ctx.createLinearGradient(doorX, doorY, doorX + doorWidth, doorY);
      doorGradient.addColorStop(0, "#8B4513");
      doorGradient.addColorStop(0.5, "#A0522D");
      doorGradient.addColorStop(1, "#8B4513");
      ctx.fillStyle = doorGradient;
      ctx.fillRect(doorX, doorY, doorWidth, doorHeight);
      ctx.strokeStyle = "#1a1a1a";
      ctx.lineWidth = 2;
      ctx.strokeRect(doorX, doorY, doorWidth, doorHeight);
      
      // Door panels
      ctx.strokeStyle = "#654321";
      ctx.lineWidth = 2;
      ctx.strokeRect(doorX + 3, doorY + 3, doorWidth - 6, doorHeight * 0.45);
      ctx.strokeRect(doorX + 3, doorY + doorHeight * 0.52, doorWidth - 6, doorHeight * 0.45);
      
      // Door knob
      ctx.fillStyle = "#FFD700";
      ctx.beginPath();
      ctx.arc(doorX + doorWidth * 0.8, doorY + doorHeight * 0.5, 4, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = "#DAA520";
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    const drawTree = (x, y, size) => {
      // Tree trunk with texture
      const trunkGradient = ctx.createLinearGradient(x - size * 0.2, y, x + size * 0.2, y);
      trunkGradient.addColorStop(0, "#3d1f00");
      trunkGradient.addColorStop(0.5, "#5C4033");
      trunkGradient.addColorStop(1, "#3d1f00");
      ctx.fillStyle = trunkGradient;
      ctx.fillRect(x - size * 0.2, y, size * 0.4, size * 0.8);
      ctx.strokeStyle = "#2d1600";
      ctx.lineWidth = 2;
      ctx.strokeRect(x - size * 0.2, y, size * 0.4, size * 0.8);
      
      // Tree foliage with gradient (multiple layers for depth)
      // Back layer
      const foliageGradient1 = ctx.createRadialGradient(x, y - size * 0.3, 0, x, y - size * 0.3, size * 0.6);
      foliageGradient1.addColorStop(0, "#90EE90");
      foliageGradient1.addColorStop(1, "#228B22");
      ctx.fillStyle = foliageGradient1;
      ctx.beginPath();
      ctx.arc(x, y - size * 0.3, size * 0.6, 0, 2 * Math.PI);
      ctx.fill();
      
      // Left side
      const foliageGradient2 = ctx.createRadialGradient(x - size * 0.3, y, 0, x - size * 0.3, y, size * 0.5);
      foliageGradient2.addColorStop(0, "#98FB98");
      foliageGradient2.addColorStop(1, "#2E8B57");
      ctx.fillStyle = foliageGradient2;
      ctx.beginPath();
      ctx.arc(x - size * 0.3, y, size * 0.5, 0, 2 * Math.PI);
      ctx.fill();
      
      // Right side
      const foliageGradient3 = ctx.createRadialGradient(x + size * 0.3, y, 0, x + size * 0.3, y, size * 0.5);
      foliageGradient3.addColorStop(0, "#98FB98");
      foliageGradient3.addColorStop(1, "#2E8B57");
      ctx.fillStyle = foliageGradient3;
      ctx.beginPath();
      ctx.arc(x + size * 0.3, y, size * 0.5, 0, 2 * Math.PI);
      ctx.fill();
      
      // Highlight dots for leaves
      ctx.fillStyle = "#ADFF2F";
      for (let i = 0; i < 5; i++) {
        const angle = (Math.PI * 2 * i) / 5;
        const hx = x + Math.cos(angle) * size * 0.3;
        const hy = y - size * 0.2 + Math.sin(angle) * size * 0.3;
        ctx.beginPath();
        ctx.arc(hx, hy, size * 0.08, 0, 2 * Math.PI);
        ctx.fill();
      }
    };

    // Top-left quadrant buildings and trees
    drawBuilding(100, 80, 180, 140, "#E8B4A0", "#8B0000");
    drawBuilding(320, 100, 150, 120, "#F5DEB3", "#CD5C5C");
    drawTree(550, 200, 50);
    drawTree(650, 150, 45);
    drawTree(750, 220, 55);

    // Top-right quadrant buildings and trees
    drawBuilding(1550, 80, 200, 150, "#FFE4B5", "#A52A2A");
    drawBuilding(1800, 120, 170, 130, "#DEB887", "#B22222");
    drawTree(2050, 200, 50);
    drawTree(2150, 160, 48);
    drawTree(2250, 210, 52);

    // Bottom-left quadrant buildings and trees
    drawBuilding(120, 950, 190, 145, "#F0E68C", "#DC143C");
    drawBuilding(350, 980, 160, 125, "#FFE4C4", "#C71585");
    drawTree(570, 1100, 50);
    drawTree(680, 1050, 47);
    drawTree(780, 1120, 53);

    // Bottom-right quadrant buildings and trees
    drawBuilding(1570, 970, 185, 140, "#FFDAB9", "#8B4513");
    drawBuilding(1810, 1000, 175, 135, "#F5DEB3", "#B8860B");
    drawTree(2080, 1100, 50);
    drawTree(2180, 1060, 49);
    drawTree(2270, 1130, 51);

    // Draw road borders (darker edges for realism) - SCALED FOR 2400x1350 (25% larger)
    ctx.fillStyle = "#222";
    // Horizontal road borders (LEFT-RIGHT roads) - MUCH WIDER: 350px total height (was 280px)
    ctx.fillRect(0, 500, CANVAS_WIDTH, 13);
    ctx.fillRect(0, 838, CANVAS_WIDTH, 13);
    // Vertical road borders (UP-DOWN roads) - WIDER
    ctx.fillRect(994, 0, 13, CANVAS_HEIGHT);
    ctx.fillRect(1394, 0, 13, CANVAS_HEIGHT);

    // Draw main roads with LARGER dimensions
    ctx.fillStyle = "#2b2b2b";
    // Horizontal road (LEFT-RIGHT) - MUCH WIDER: 350px height (was 280px)
    ctx.fillRect(0, 500, CANVAS_WIDTH, 350);
    // Vertical road (UP-DOWN) - WIDER: 413px width (was 330px)
    ctx.fillRect(994, 0, 413, CANVAS_HEIGHT);

    // Draw intersection center with subtle gradient
    const gradient = ctx.createRadialGradient(1200, 675, 0, 1200, 675, 188);
    gradient.addColorStop(0, "#3a3a3a");
    gradient.addColorStop(1, "#2b2b2b");
    ctx.fillStyle = gradient;
    ctx.fillRect(994, 500, 413, 350);

    // Draw lane markings with realistic dashed lines
    ctx.strokeStyle = "#FFD700";
    ctx.lineWidth = 5;
    ctx.setLineDash([38, 31]);

    // Horizontal lanes (3 lane dividers for 4 lanes) - repositioned for taller road
    ctx.beginPath();
    ctx.moveTo(0, 588);
    ctx.lineTo(994, 588);
    ctx.moveTo(1407, 588);
    ctx.lineTo(CANVAS_WIDTH, 588);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 675);
    ctx.lineTo(994, 675);
    ctx.moveTo(1407, 675);
    ctx.lineTo(CANVAS_WIDTH, 675);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 763);
    ctx.lineTo(994, 763);
    ctx.moveTo(1407, 763);
    ctx.lineTo(CANVAS_WIDTH, 763);
    ctx.stroke();

    // Vertical lanes (3 lane dividers for 4 lanes) - adjusted for wider horizontal road
    ctx.beginPath();
    ctx.moveTo(1096, 0);
    ctx.lineTo(1096, 500);
    ctx.moveTo(1096, 850);
    ctx.lineTo(1096, CANVAS_HEIGHT);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(1200, 0);
    ctx.lineTo(1200, 500);
    ctx.moveTo(1200, 850);
    ctx.lineTo(1200, CANVAS_HEIGHT);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(1304, 0);
    ctx.lineTo(1304, 500);
    ctx.moveTo(1304, 850);
    ctx.lineTo(1304, CANVAS_HEIGHT);
    ctx.stroke();

    ctx.setLineDash([]);

    // Draw CENTER DIVIDERS (double solid yellow lines) - separate opposite traffic
    ctx.strokeStyle = "#FFD700";
    ctx.lineWidth = 4;

    // Horizontal center divider (between left and right traffic)
    ctx.beginPath();
    ctx.moveTo(0, 671);
    ctx.lineTo(994, 671);
    ctx.moveTo(1407, 671);
    ctx.lineTo(CANVAS_WIDTH, 671);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 679);
    ctx.lineTo(994, 679);
    ctx.moveTo(1407, 679);
    ctx.lineTo(CANVAS_WIDTH, 679);
    ctx.stroke();

    // Vertical center divider (between up and down traffic)
    ctx.beginPath();
    ctx.moveTo(1196, 0);
    ctx.lineTo(1196, 500);
    ctx.moveTo(1196, 850);
    ctx.lineTo(1196, CANVAS_HEIGHT);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(1204, 0);
    ctx.lineTo(1204, 500);
    ctx.moveTo(1204, 850);
    ctx.lineTo(1204, CANVAS_HEIGHT);
    ctx.stroke();

    // Draw bold stop lines - adjusted for wider horizontal road
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 8;
    ctx.beginPath();
    // Right side stop line (taller for wider horizontal road)
    ctx.moveTo(1013, 500);
    ctx.lineTo(1013, 850);
    // Left side stop line (taller for wider horizontal road)
    ctx.moveTo(1388, 500);
    ctx.lineTo(1388, 850);
    // Down side stop line
    ctx.moveTo(994, 519);
    ctx.lineTo(1407, 519);
    // Up side stop line (moved up to match crosswalk)
    ctx.moveTo(994, 865);
    ctx.lineTo(1407, 865);
    ctx.stroke();

    // Draw realistic crosswalks (zebra stripes) - SCALED for 2400x1350 canvas
    ctx.fillStyle = "#FFFFFF";
    const stripeWidth = 19;
    const stripeGap = 10;

    // Top crosswalk (wider for vertical road)
    for (let i = 0; i < 413; i += stripeWidth + stripeGap) {
      ctx.fillRect(994 + i, 485, stripeWidth, 15);
    }

    // Bottom crosswalk (wider for vertical road) - moved up from stop line
    for (let i = 0; i < 413; i += stripeWidth + stripeGap) {
      ctx.fillRect(994 + i, 850, stripeWidth, 15);
    }

    // Left crosswalk (taller for horizontal road) - 350px tall
    for (let i = 0; i < 350; i += stripeWidth + stripeGap) {
      ctx.fillRect(979, 500 + i, 15, stripeWidth);
    }

    // Right crosswalk (taller for horizontal road) - 350px tall
    for (let i = 0; i < 350; i += stripeWidth + stripeGap) {
      ctx.fillRect(1407, 500 + i, 15, stripeWidth);
    }
  }, []);

  // Draw signals
  const drawSignals = useCallback((ctx) => {
    const state = stateRef.current;
    const signals = state.signals;
    const currentGreen = state.currentGreen;
    const currentYellow = state.currentYellow;

    const directionNames = ["RIGHT", "DOWN", "LEFT", "UP"];

    for (let i = 0; i < NO_OF_SIGNALS; i++) {
      const coord = signalCoords[i];

      // Draw signal box (scaled up 25% for larger canvas)
      ctx.fillStyle = "#222";
      ctx.fillRect(coord.x, coord.y, 100, 125);
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 3;
      ctx.strokeRect(coord.x, coord.y, 100, 125);

      // Draw signal lights (scaled up 25%)
      const lightY = coord.y + 13;

      // Red light
      ctx.fillStyle = i === currentGreen ? "#400" : "#F00";
      ctx.beginPath();
      ctx.arc(coord.x + 50, lightY, 15, 0, 2 * Math.PI);
      ctx.fill();

      // Yellow light
      ctx.fillStyle =
        i === currentGreen && currentYellow === 1 ? "#FF0" : "#440";
      ctx.beginPath();
      ctx.arc(coord.x + 50, lightY + 38, 15, 0, 2 * Math.PI);
      ctx.fill();

      // Green light
      ctx.fillStyle =
        i === currentGreen && currentYellow === 0 ? "#0F0" : "#040";
      ctx.beginPath();
      ctx.arc(coord.x + 50, lightY + 75, 15, 0, 2 * Math.PI);
      ctx.fill();

      // Emergency mode override (scaled light positions)
      if (state.emergencyMode) {
        const dirIndex = ["right", "down", "left", "up"].indexOf(
          state.emergencyDirection
        );
        if (i === dirIndex) {
          // Green for emergency direction
          ctx.fillStyle = "#0F0";
          ctx.beginPath();
          ctx.arc(coord.x + 50, lightY + 75, 15, 0, 2 * Math.PI);
          ctx.fill();
        } else {
          // Red for others
          ctx.fillStyle = "#F00";
          ctx.beginPath();
          ctx.arc(coord.x + 50, lightY, 15, 0, 2 * Math.PI);
          ctx.fill();
        }
      }

      // Draw timer text (scaled font size)
      ctx.fillStyle = "#FFF";
      ctx.font = "bold 20px Arial";
      ctx.textAlign = "center";

      let timerText;
      if (state.emergencyMode) {
        const dirIndex = ["right", "down", "left", "up"].indexOf(
          state.emergencyDirection
        );
        if (i === dirIndex) {
          // Show countdown for emergency direction
          if (state.currentYellow === 0) {
            // Green phase - show remaining green time
            timerText = signals[i].green === 0 ? "SLOW" : signals[i].green;
          } else {
            // Yellow phase - show remaining yellow time
            timerText = signals[i].yellow === 0 ? "STOP" : signals[i].yellow;
          }
        } else {
          // Other directions show STOP or countdown
          timerText = signals[i].red <= 10 ? signals[i].red : "STOP";
        }
      } else if (i === currentGreen) {
        if (currentYellow === 1) {
          timerText = signals[i].yellow === 0 ? "STOP" : signals[i].yellow;
        } else {
          timerText = signals[i].green === 0 ? "SLOW" : signals[i].green;
        }
      } else {
        timerText =
          signals[i].red <= 10
            ? signals[i].red === 0
              ? "GO"
              : signals[i].red
            : "---";
      }

      ctx.fillText(timerText, coord.x + 50, coord.y - 13);

      // Draw vehicle count (scaled position and font)
      const direction = ["right", "down", "left", "up"][i];
      const crossed = state.vehicles[direction].crossed;
      ctx.fillText(crossed, coord.x + 50, coord.y + 144);
    }
  }, []);

  // Main animation loop
  const animate = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    const state = stateRef.current;
    const now = Date.now();

    // Update every frame
    drawIntersection(ctx);

    // Move and draw all vehicles
    const directions = ["right", "down", "left", "up"];
    directions.forEach((direction) => {
      for (let lane = 0; lane < 4; lane++) {
        state.vehicles[direction][lane].forEach((vehicle) => {
          vehicle.move();
          vehicle.draw(ctx);
        });

        // Remove vehicles that are off-screen
        state.vehicles[direction][lane] = state.vehicles[direction][
          lane
        ].filter((vehicle) => {
          if (direction === "right") return vehicle.x < CANVAS_WIDTH + 100;
          if (direction === "left") return vehicle.x > -100;
          if (direction === "down") return vehicle.y < CANVAS_HEIGHT + 100;
          if (direction === "up") return vehicle.y > -100;
          return true;
        });
      }
    });

    drawSignals(ctx);

    // Update UI stats
    setTotalCarbonEmission(state.totalCarbonEmission);
    setRoadEmissions({ ...state.roadEmissions });

    // Update every second
    if (now - state.lastSecondTime >= 1000) {
      updateSignals();
      setTimeElapsed((prev) => prev + 1);
      state.lastSecondTime = now;
    }

    // Generate vehicles periodically (every 750ms)
    if (now - state.lastUpdateTime >= 750) {
      generateVehicle();
      state.lastUpdateTime = now;
    }

    animationFrameRef.current = requestAnimationFrame(animate);
  }, [drawIntersection, drawSignals, updateSignals, generateVehicle]);

  // Initialize and start simulation
  useEffect(() => {
    loadImages();
    initializeSignals();
    stateRef.current.lastUpdateTime = Date.now();
    stateRef.current.lastSecondTime = Date.now();

    // Wait for images to load before starting animation
    const checkImagesAndStart = () => {
      if (imagesLoadedRef.current) {
        animationFrameRef.current = requestAnimationFrame(animate);
      } else {
        setTimeout(checkImagesAndStart, 100);
      }
    };
    checkImagesAndStart();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [loadImages, initializeSignals, animate]);

  // Format carbon emission
  const formatCarbon = (value) => {
    if (value < 1000) return `${value.toFixed(2)} µg`;
    if (value < 1000000) return `${(value / 1000).toFixed(2)} mg`;
    if (value < 1000000000) return `${(value / 1000000).toFixed(2)} g`;
    return `${(value / 1000000000).toFixed(2)} kg`;
  };

  return (
    <div className="traffic-simulation">
      <canvas
        ref={canvasRef}
        width={CANVAS_WIDTH}
        height={CANVAS_HEIGHT}
        className="simulation-canvas"
      />
      <div className="info-panel">
        <h3 className="panel-title">📊 Statistics</h3>
        <div className="info-item">
          <span className="info-label">Time Elapsed:</span>
          <span className="info-value">{timeElapsed}s</span>
        </div>
        <div className="info-item">
          <span className="info-label">Total Carbon:</span>
          <span className="info-value">
            {formatCarbon(totalCarbonEmission)}
          </span>
        </div>

        <h4 className="section-title">🛣️ Road Emissions</h4>
        <div className="road-emissions">
          <div className="emission-row">
            <span className="road-label">→ Right:</span>
            <span className="emission-value">
              {formatCarbon(roadEmissions.right)}
            </span>
          </div>
          <div className="emission-row">
            <span className="road-label">↓ Down:</span>
            <span className="emission-value">
              {formatCarbon(roadEmissions.down)}
            </span>
          </div>
          <div className="emission-row">
            <span className="road-label">← Left:</span>
            <span className="emission-value">
              {formatCarbon(roadEmissions.left)}
            </span>
          </div>
          <div className="emission-row">
            <span className="road-label">↑ Up:</span>
            <span className="emission-value">
              {formatCarbon(roadEmissions.up)}
            </span>
          </div>
        </div>

        {emergencyMode && (
          <div className="emergency-alert">
            🚨 EMERGENCY MODE 🚨
            <div className="emergency-direction">
              Ambulance on {emergencyDirection?.toUpperCase()} lane
            </div>
          </div>
        )}
      </div>

      <div className="legend">
        <h3>🚗 Vehicle Types</h3>
        <div className="legend-item">🚗 Car</div>
        <div className="legend-item">🚌 Bus</div>
        <div className="legend-item">🚚 Truck</div>
        <div className="legend-item">🛺 Rickshaw</div>
        <div className="legend-item">🏍️ Bike</div>
        <div className="legend-item">🚑 Ambulance</div>
      </div>
    </div>
  );
};

export default TrafficSimulation;
