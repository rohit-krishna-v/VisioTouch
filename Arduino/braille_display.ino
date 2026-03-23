#include <Servo.h>
#include <SoftwareSerial.h>

SoftwareSerial BT(10, 11);   // RX=10, TX=11 → HC-05

// ── 6 servos for ONE Braille cell ────────────────────────────────
// For a seminar prototype, one cell is enough.
// Scale by repeating servo arrays for more cells.
Servo servos[6];
int servoPins[6] = {2, 3, 4, 5, 6, 7};

const int PIN_UP   = 90;   // servo angle when dot is raised
const int PIN_DOWN = 0;    // servo angle when dot is lowered
const int RESET_DELAY = 200;  // ms to lower all pins before next char

String btBuffer = "";
String serialBuffer = "";

void setup() {
  Serial.begin(9600);
  BT.begin(9600);

  for (int i = 0; i < 6; i++) {
    servos[i].attach(servoPins[i]);
    servos[i].write(PIN_DOWN);
  }
  Serial.println("Braille display ready. Waiting for patterns...");
}

void displayPattern(String pattern) {
  if (pattern.length() != 6) return;

  // Step 1: lower all pins first
  for (int i = 0; i < 6; i++) servos[i].write(PIN_DOWN);
  delay(RESET_DELAY);

  // Step 2: raise pins where bit = '1'
  for (int i = 0; i < 6; i++) {
    if (pattern[i] == '1') servos[i].write(PIN_UP);
  }

  // Log to Serial monitor for debugging
  Serial.print("Pattern: ");
  Serial.println(pattern);
}

void loop() {
  // Read from Bluetooth
  while (BT.available()) {
    char c = BT.read();
    if (c == '\n') {
      btBuffer.trim();
      if (btBuffer.length() == 6) {
        displayPattern(btBuffer);
      }
      btBuffer = "";
    } else {
      btBuffer += c;
    }
  }

  // Also read from USB Serial (for testing without Bluetooth)
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      serialBuffer.trim();
      if (serialBuffer.length() == 6) {
        displayPattern(serialBuffer);
      }
      serialBuffer = "";
    } else {
      serialBuffer += c;
    }
  }
}