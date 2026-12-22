/***********************************************************************
* retro-1130/emulator Envir.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* Centrally-referenced properties and methods for the 1130 emulator.
* This object provides throttling for the Processor and properties for
* the Processor and other objects that need to reference a common set
* of properties.
************************************************************************
* 2022-11-05  P.Kimpel
*   Original version, from retro-1620.
***********************************************************************/

export {Envir};

import {Timer} from "./Timer.js";


class Envir {

    // Static properties

    static maxMemorySize = 32768;       // maximum allowable memory on a 1130, words
    static minSliceTime = 5;            // minimum time slice before throttling, ms

    static wordBits = 16;
    static wordMask = 0xFFFF;
    static signBitMask = 0x8000;
    static magnitudeMask = 0x7FFF;

    // Table of 9-bit codes with odd parity computed over the low-order 8 bits.
    // Having the table include all 512 possible codes for eight bits means that
    // indexing with an 9-bit code having bad (even) parity will return the
    // corresponding code with good (odd) parity.
    static oddParity8 = [
        0b100000000, 0b000000001, 0b000000010, 0b100000011, 0b000000100, 0b100000101, 0b100000110, 0b000000111, // 0-7
        0b000001000, 0b100001001, 0b100001010, 0b000001011, 0b100001100, 0b000001101, 0b000001110, 0b100001111, // 8-15
        0b000010000, 0b100010001, 0b100010010, 0b000010011, 0b100010100, 0b000010101, 0b000010110, 0b100010111, // 16-23
        0b100011000, 0b000011001, 0b000011010, 0b100011011, 0b000011100, 0b100011101, 0b100011110, 0b000011111, // 24-31
        0b000100000, 0b100100001, 0b100100010, 0b000100011, 0b100100100, 0b000100101, 0b000100110, 0b100100111, // 32-39
        0b100101000, 0b000101001, 0b000101010, 0b100101011, 0b000101100, 0b100101101, 0b100101110, 0b000101111, // 40-47
        0b100110000, 0b000110001, 0b000110010, 0b100110011, 0b000110100, 0b100110101, 0b100110110, 0b000110111, // 48-55
        0b000111000, 0b100111001, 0b100111010, 0b000111011, 0b100111100, 0b000111101, 0b000111110, 0b100111111, // 56-63
        0b001000000, 0b101000001, 0b101000010, 0b001000011, 0b101000100, 0b001000101, 0b001000110, 0b101000111, // 64-71
        0b101001000, 0b001001001, 0b001001010, 0b101001011, 0b001001100, 0b101001101, 0b101001110, 0b001001111, // 72-79
        0b101010000, 0b001010001, 0b001010010, 0b101010011, 0b001010100, 0b101010101, 0b101010110, 0b001010111, // 80-87
        0b001011000, 0b101011001, 0b101011010, 0b001011011, 0b101011100, 0b001011101, 0b001011110, 0b101011111, // 88-95
        0b101100000, 0b001100001, 0b001100010, 0b101100011, 0b001100100, 0b101100101, 0b101100110, 0b001100111, // 96-103
        0b001101000, 0b101101001, 0b101101010, 0b001101011, 0b101101100, 0b001101101, 0b001101110, 0b101101111, // 104-111
        0b001110000, 0b101110001, 0b101110010, 0b001110011, 0b101110100, 0b001110101, 0b001110110, 0b101110111, // 112-119
        0b101111000, 0b001111001, 0b001111010, 0b101111011, 0b001111100, 0b101111101, 0b101111110, 0b001111111, // 120-127
        0b010000000, 0b110000001, 0b110000010, 0b010000011, 0b110000100, 0b010000101, 0b010000110, 0b110000111, // 128-135
        0b110001000, 0b010001001, 0b010001010, 0b110001011, 0b010001100, 0b110001101, 0b110001110, 0b010001111, // 136-143
        0b110010000, 0b010010001, 0b010010010, 0b110010011, 0b010010100, 0b110010101, 0b110010110, 0b010010111, // 144-151
        0b010011000, 0b110011001, 0b110011010, 0b010011011, 0b110011100, 0b010011101, 0b010011110, 0b110011111, // 152-159
        0b110100000, 0b010100001, 0b010100010, 0b110100011, 0b010100100, 0b110100101, 0b110100110, 0b010100111, // 160-167
        0b010101000, 0b110101001, 0b110101010, 0b010101011, 0b110101100, 0b010101101, 0b010101110, 0b110101111, // 168-175
        0b010110000, 0b110110001, 0b110110010, 0b010110011, 0b110110100, 0b010110101, 0b010110110, 0b110110111, // 176-183
        0b110111000, 0b010111001, 0b010111010, 0b110111011, 0b010111100, 0b110111101, 0b110111110, 0b010111111, // 184-191
        0b111000000, 0b011000001, 0b011000010, 0b111000011, 0b011000100, 0b111000101, 0b111000110, 0b011000111, // 192-199
        0b011001000, 0b111001001, 0b111001010, 0b011001011, 0b111001100, 0b011001101, 0b011001110, 0b111001111, // 200-207
        0b011010000, 0b111010001, 0b111010010, 0b011010011, 0b111010100, 0b011010101, 0b011010110, 0b111010111, // 208-215
        0b111011000, 0b011011001, 0b011011010, 0b111011011, 0b011011100, 0b111011101, 0b111011110, 0b011011111, // 216-223
        0b011100000, 0b111100001, 0b111100010, 0b011100011, 0b111100100, 0b011100101, 0b011100110, 0b111100111, // 224-231
        0b111101000, 0b011101001, 0b011101010, 0b111101011, 0b011101100, 0b111101101, 0b111101110, 0b011101111, // 232-239
        0b111110000, 0b011110001, 0b011110010, 0b111110011, 0b011110100, 0b111110101, 0b111110110, 0b011110111, // 240-247
        0b011111000, 0b111111001, 0b111111010, 0b011111011, 0b111111100, 0b011111101, 0b011111110, 0b111111111, // 248-255
        0b100000000, 0b000000001, 0b000000010, 0b100000011, 0b000000100, 0b100000101, 0b100000110, 0b000000111, // 256-263
        0b000001000, 0b100001001, 0b100001010, 0b000001011, 0b100001100, 0b000001101, 0b000001110, 0b100001111, // 264-271
        0b000010000, 0b100010001, 0b100010010, 0b000010011, 0b100010100, 0b000010101, 0b000010110, 0b100010111, // 272-279
        0b100011000, 0b000011001, 0b000011010, 0b100011011, 0b000011100, 0b100011101, 0b100011110, 0b000011111, // 280-287
        0b000100000, 0b100100001, 0b100100010, 0b000100011, 0b100100100, 0b000100101, 0b000100110, 0b100100111, // 288-295
        0b100101000, 0b000101001, 0b000101010, 0b100101011, 0b000101100, 0b100101101, 0b100101110, 0b000101111, // 296-303
        0b100110000, 0b000110001, 0b000110010, 0b100110011, 0b000110100, 0b100110101, 0b100110110, 0b000110111, // 304-311
        0b000111000, 0b100111001, 0b100111010, 0b000111011, 0b100111100, 0b000111101, 0b000111110, 0b100111111, // 312-319
        0b001000000, 0b101000001, 0b101000010, 0b001000011, 0b101000100, 0b001000101, 0b001000110, 0b101000111, // 320-327
        0b101001000, 0b001001001, 0b001001010, 0b101001011, 0b001001100, 0b101001101, 0b101001110, 0b001001111, // 328-335
        0b101010000, 0b001010001, 0b001010010, 0b101010011, 0b001010100, 0b101010101, 0b101010110, 0b001010111, // 336-343
        0b001011000, 0b101011001, 0b101011010, 0b001011011, 0b101011100, 0b001011101, 0b001011110, 0b101011111, // 344-351
        0b101100000, 0b001100001, 0b001100010, 0b101100011, 0b001100100, 0b101100101, 0b101100110, 0b001100111, // 352-359
        0b001101000, 0b101101001, 0b101101010, 0b001101011, 0b101101100, 0b001101101, 0b001101110, 0b101101111, // 360-367
        0b001110000, 0b101110001, 0b101110010, 0b001110011, 0b101110100, 0b001110101, 0b001110110, 0b101110111, // 368-375
        0b101111000, 0b001111001, 0b001111010, 0b101111011, 0b001111100, 0b101111101, 0b101111110, 0b001111111, // 376-383
        0b010000000, 0b110000001, 0b110000010, 0b010000011, 0b110000100, 0b010000101, 0b010000110, 0b110000111, // 384-391
        0b110001000, 0b010001001, 0b010001010, 0b110001011, 0b010001100, 0b110001101, 0b110001110, 0b010001111, // 392-399
        0b110010000, 0b010010001, 0b010010010, 0b110010011, 0b010010100, 0b110010101, 0b110010110, 0b010010111, // 400-407
        0b010011000, 0b110011001, 0b110011010, 0b010011011, 0b110011100, 0b010011101, 0b010011110, 0b110011111, // 408-415
        0b110100000, 0b010100001, 0b010100010, 0b110100011, 0b010100100, 0b110100101, 0b110100110, 0b010100111, // 416-423
        0b010101000, 0b110101001, 0b110101010, 0b010101011, 0b110101100, 0b010101101, 0b010101110, 0b110101111, // 424-431
        0b010110000, 0b110110001, 0b110110010, 0b010110011, 0b110110100, 0b010110101, 0b010110110, 0b110110111, // 432-439
        0b110111000, 0b010111001, 0b010111010, 0b110111011, 0b010111100, 0b110111101, 0b110111110, 0b010111111, // 440-447
        0b111000000, 0b011000001, 0b011000010, 0b111000011, 0b011000100, 0b111000101, 0b111000110, 0b011000111, // 448-455
        0b011001000, 0b111001001, 0b111001010, 0b011001011, 0b111001100, 0b011001101, 0b011001110, 0b111001111, // 456-463
        0b011010000, 0b111010001, 0b111010010, 0b011010011, 0b111010100, 0b011010101, 0b011010110, 0b111010111, // 464-471
        0b111011000, 0b011011001, 0b011011010, 0b111011011, 0b011011100, 0b111011101, 0b111011110, 0b011011111, // 472-479
        0b011100000, 0b111100001, 0b111100010, 0b011100011, 0b111100100, 0b011100101, 0b011100110, 0b111100111, // 480-487
        0b111101000, 0b011101001, 0b011101010, 0b111101011, 0b011101100, 0b111101101, 0b111101110, 0b011101111, // 488-495
        0b111110000, 0b011110001, 0b011110010, 0b111110011, 0b011110100, 0b111110101, 0b111110110, 0b011110111, // 496-503
        0b011111000, 0b111111001, 0b111111010, 0b011111011, 0b111111100, 0b011111101, 0b011111110, 0b111111111];// 504-511

    // Table of 1130 model numbers and attributes:
    //      memory is the memory size in words
    //      speed is the memory cycle time in milliseconds
    //      disk indicates whether the configuration can support disk storage.
    static modelAttributes = {
        "1A": {memory:  4096, speed: 0.0036, disk: false},
        "1B": {memory:  8192, speed: 0.0036, disk: false},
        "1C": {memory: 16384, speed: 0.0036, disk: false},
        "1D": {memory: 32768, speed: 0.0036, disk: false},
        "2A": {memory:  4096, speed: 0.0036, disk: true },
        "2B": {memory:  8192, speed: 0.0036, disk: true },
        "2C": {memory: 16384, speed: 0.0036, disk: true },
        "2D": {memory: 32768, speed: 0.0036, disk: true },
        "3B": {memory:  8192, speed: 0.0022, disk: true },
        "3C": {memory: 16384, speed: 0.0022, disk: true },
        "3D": {memory: 32768, speed: 0.0022, disk: true },
        "4A": {memory:  4096, speed: 0.0036, disk: true },
        "4B": {memory:  8192, speed: 0.0036, disk: true },
        "5B": {memory:  8192, speed: 0.0022, disk: false},
        "5C": {memory: 16384, speed: 0.0022, disk: false},
        "5D": {memory: 32768, speed: 0.0033, disk: false},
    };

    // Unicode codepoints for special 1130 characters
    static glyphPillow = "\u25AE";
    static glyphRecMark = "\u2021";
    static glyphGroupMark = "\u2262";


    // Public Instance Properties

    cycleTime = 0;                      // 1130 memory cycle period, ms (varies by configuration)
    eTime = 0;                          // current emulation time, ms
    eTimeSliceEnd = 0;                  // current emulation time slice end time, ms
    governor = new Timer();             // throttling delay timer
    hasDisk = false;                    // true if model has an inbuilt disk drive
    memorySize = 0;                     // configured core memory size, words
    model = "";                         // 1130 model designation (1A, 3B, etc.)
    tickTime = 0;                       // 1130 clock period, ms (T-clock period => cycleTime/8)


    /**************************************/
    configure(model) {
        /* Called by system initialization to set the memory cycle time in
        milliseconds and the memory size in words */
        const atts = Envir.modelAttributes[model];

        this.model = model;
        if (atts) {
            this.cycleTime = atts.speed;        // memory cycle time, ms
            this.tickTime = this.cycleTime/8;   // T-clock period, ms
            this.memorySize = atts.memory;      // words
            this.hasDisk = atts.disk;
        }

        return atts;
    }

    /**************************************/
    startTiming() {
        /* Initializes the emulation timing to real-world time and starts a
        new throttling timeslice */

        this.eTime = performance.now();
        this.eTimeSliceEnd = this.eTime + Envir.minSliceTime;
    }

    /**************************************/
    restartTiming() {
        /* Synchronizes the emulation timing to real-world time without starting
        a new timeslice */

        this.eTime = performance.now();
    }

    /**************************************/
    tick() {
        /* Increments the emulation clock by one T-clock time. Returns true
        if the time slice has expired */

        this.eTime += this.tickTime;
        return (this.eTime >= this.eTimeSliceEnd);
    }

    /**************************************/
    throttle() {
        /* Returns a promise that unconditionally resolves after a delay to
        allow browser real time to catch up with the emulation clock, this.eTime.
        Since most browsers will force a nested setTimeout() to wait for a
        minimum of 4ms, Timer.delayUntil() will not delay if the difference
        between real time (as reported by performance.now()) and emulation time
        is less than Timer.minTimeout. Also advances the time slice next ending
        time if the current time slice has ended */

        if (this.eTime >= this.eTimeSliceEnd) {
            this.eTimeSliceEnd += Envir.minSliceTime;
        }

        return this.governor.delayUntil(this.eTime);
    }

} // class Envir
