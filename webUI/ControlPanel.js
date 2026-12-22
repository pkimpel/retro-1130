/***********************************************************************
* retro-1130/webUI ControlPanel.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* IBM-1130 emulator support class implementing display and behavior
* for the main control panel.
************************************************************************
* 2026-11-20  P.Kimpel
*   Original version, extracted from retro-1620 ControlPanel.js.
***********************************************************************/

export {ControlPanel};

import * as Version from "../emulator/Version.js";
import {Envir} from "../emulator/Envir.js";
import {FlipFlop} from "../emulator/FlipFlop.js";
import {Register} from "../emulator/Register.js";
import {Timer} from "../emulator/Timer.js";
import {openPopup} from "./PopupUtil.js";

import {ColoredLamp} from "./ColoredLamp.js";
import {PanelLamp} from "./PanelLamp.js";
import {PanelRegister} from "./PanelRegister.js";
import {ConsoleModeSwitch} from "./ConsoleModeSwitch.js";
import {PanelButton} from "./PanelButton.js";
import {ConsoleToggleSwitch} from "./ConsoleToggleSwitch.js";
import {SimpleToggleSwitch} from "./SimpleToggleSwitch.js";

class ControlPanel {

    // Static class properties

    static displayAlpha = 0.01;         // running average decay factor
    static displayRefreshPeriod = 50;   // ms
    static lampFreezeThreshold = FlipFlop.lampPersistence*2;
    static offSwitchImage = "./resources/ToggleLargeDown.png";
    static onSwitchImage = "./resources/ToggleLargeUp.png";
    static windowHeight = 582;          // window innerHeight, pixels
    static windowWidth = 1100;          // window innerWidth, pixels

    // Public instance properties

    doc = null;                         // window document object
    innerHeight = 0;                    // window specified innerHeight
    window = null;                      // window object

    avgInstructionRate = 0;             // running average instructions/sec
    emulationSlowed = false;            // true => emulation has been throttled by browser
    intervalToken = 0;                  // panel refresh timer cancel token
    lastETime = 0;                      // last emulation clock value
    lastInstructionCount = 0;           // prior total instruction count (for average)
    lastRunTime = 0;                    // prior total run time (for average), ms
    slowdownStartStamp = 0;             // timestamp when the current tab throttling occurred
    statsView = 0;                      // visibility of run-time statistics


    /**************************************/
    constructor(context) {
        /* Constructs the 1130 control panel controls and wires up their events.
        "context" is an object passing other objects and callback functions from
        the global script:
            processor is the Processor object
            systemShutDown() shuts down the emulator
        */

        this.context = context;
        this.config = context.config;
        this.systemShutdown = context.systemShutdown;

        this.boundBeforeUnload = this.beforeUnload.bind(this);
        this.boundChangeVisibility = this.changeVisibility.bind(this);
        this.boundControlSwitchClick = this.controlSwitchClick.bind(this);
        this.boundDataSwitchClick = this.dataSwitchClick.bind(this);
        this.boundEmergencyOffClick = this.emergencyOffClick.bind(this);
        this.boundModeSwitchClick = this.modeSwitchClick.bind(this);
        this.boundOpenDebugPanel = this.openDebugPanel.bind(this);
        this.boundPanelUnload = this.panelUnload.bind(this);
        this.boundShutDown = this.shutDown.bind(this);
        this.boundUpdatePanel = this.updatePanel.bind(this);

        // Create the Control Panel window
        let geometry = this.config.formatWindowGeometry("ControlPanel");
        if (geometry.length) {
            [this.innerWidth, this.innerHeight, this.windowLeft, this.windowTop] =
                    this.config.getWindowGeometry("ControlPanel");
        } else {
            this.innerHeight = ControlPanel.windowHeight;
            this.innerWidth =  ControlPanel.windowWidth;
            this.windowLeft =  screen.availWidth - ControlPanel.windowWidth;
            this.windowTop =   0;
            geometry = `,left=${this.windowLeft},top=${this.windowTop}` +
                       `,innerWidth=${this.innerWidth},innerHeight=${this.innerHeight}`;
        }

        openPopup(window, "../webUI/ControlPanel.html", "retro-1130.ControlPanel",
                "location=no,scrollbars,resizable" + geometry,
                this, this.panelOnLoad);
    }

    /**************************************/
    $$(id) {
        /* Returns a DOM element from its id property. Cannot be called until
        panelOnLoad is called */

        return this.doc.getElementById(id);
    }

    /**************************************/
    alert(msg) {
        /* Displays an alert from the Control Panel window. This method allows
        Processor and other components to generate alerts without having direct
        access to the UI */

        this.window.alert(msg);
    }

    /**************************************/
    panelOnLoad(ev) {
        /* Initializes the Control Panel window and user interface */
        const p = this.context.processor;
        let panel = null;               // panel DOM object

        this.doc = ev.target;
        this.window = this.doc.defaultView;
        let body = this.doc.body;
        this.$$("EmulatorVersion").textContent = Version.retro1130Version;

        // Main Panel registers.
        this.IReg = new PanelRegister(this.doc, "IR", 1, 15);
        this.MReg = new PanelRegister(this.doc, "MR", 1, 15);
        this.BReg = new PanelRegister(this.doc, "BR", 0, 15);
        this.DReg = new PanelRegister(this.doc, "DR", 0, 15);
        this.AReg = new PanelRegister(this.doc, "AR", 0, 15);
        this.QReg = new PanelRegister(this.doc, "QR", 0, 15);

        this.TReg =  new PanelRegister(this.doc, "T",  0, 7);
        this.ORReg = new PanelRegister(this.doc, "OR", 0, 4);
        this.ILReg = new PanelRegister(this.doc, "IL", 0, 5);
        this.CEReg = new PanelRegister(this.doc, "CE", 1, 8);
        this.CCReg = new PanelRegister(this.doc, "CC", 0, 5);

        // Execution State flip-flops.
        this.I1FF =  new PanelLamp(this.doc, "I1");
        this.I2FF =  new PanelLamp(this.doc, "I2");
        this.IXFF =  new PanelLamp(this.doc, "IX");
        this.IAFF =  new PanelLamp(this.doc, "IA");
        this.E1FF =  new PanelLamp(this.doc, "E1");
        this.E2FF =  new PanelLamp(this.doc, "E2");
        this.E3FF =  new PanelLamp(this.doc, "E3");
        this.X7FF =  new PanelLamp(this.doc, "X7");

        // Operation flip-flops.
        this.F5FF = new PanelLamp(this.doc, "IF5");
        this.T6FF = new PanelLamp(this.doc, "IT6");
        this.T7FF = new PanelLamp(this.doc, "IT7");
        this.M8FF = new PanelLamp(this.doc, "IM8");
        this.M9FF = new PanelLamp(this.doc, "IM9");

        this.P1FF =  new PanelLamp(this.doc, "P1");
        this.P2FF =  new PanelLamp(this.doc, "P2");
        this.WFF =   new PanelLamp(this.doc, "W");
        this.ADDFF = new PanelLamp(this.doc, "ADD");
        this.ACFF =  new PanelLamp(this.doc, "AC");
        this.SCFF =  new PanelLamp(this.doc, "SC");

        this.XR1FF = new PanelLamp(this.doc, "XR1");
        this.XR2FF = new PanelLamp(this.doc, "XR2");
        this.XR3FF = new PanelLamp(this.doc, "XR3");

        this.ASFF =  new PanelLamp(this.doc, "AS");
        this.TCFF =  new PanelLamp(this.doc, "TC");
        this.ZRFF =  new PanelLamp(this.doc, "ZR");

        this.CFF  =  new PanelLamp(this.doc, "CRC");
        this.OFF  =  new PanelLamp(this.doc, "CRO");

        // Synchronous Communication Adapter flip-flops.
        this.RDYFF = new PanelLamp(this.doc, "RDY");
        this.ABLFF = new PanelLamp(this.doc, "ABL");
        this.RECFF = new PanelLamp(this.doc, "REC");
        this.TSMFF = new PanelLamp(this.doc, "TSM");
        this.BFRFF = new PanelLamp(this.doc, "BFR");
        this.CLXFF = new PanelLamp(this.doc, "CLX");
        this.DIFF =  new PanelLamp(this.doc, "DI");
        this.CPFF =  new PanelLamp(this.doc, "CP");

        // Console Toggle switches.
        this.powerSwitch = new ConsoleToggleSwitch(this.doc, "PowerSwitch", "POWER", "ON", "OFF");
        this.alarmSwitch = new ConsoleToggleSwitch(this.doc, "AlarmSwitch", "ALARM", "ON", "OFF");
        this.alarmSwitch.set(this.config.getNode("ControlPanel.alarmSwitch"));
        this.keyboardSwitch = new ConsoleToggleSwitch(this.doc, "KeyboardSwitch", "KEYBOARD", "CONSOLE", "KEYBOARD");
        this.keyboardSwitch.set(this.config.getNode("ControlPanel.keyboardSwitch"));

        // Console Status lamps.
        this.spare1Lamp = new ColoredLamp(this.doc, "Spare1Lamp", "whiteLampLit");
        this.diskUnlockLamp = new ColoredLamp(this.doc, "DiskUnlockLamp", "whiteLampLit");
        this.fileReadyLamp = new ColoredLamp(this.doc, "FileReadyLamp", "greenLampLit");
        this.runLamp = new ColoredLamp(this.doc, "RunLamp", "greenLampLit");
        this.parityCheckLamp = new ColoredLamp(this.doc, "ParityCheckLamp", "redLampLit");
        this.kbSelectLamp = new ColoredLamp(this.doc, "KBSelectLamp", "whiteLampLit");
        this.formsCheckLamp = new ColoredLamp(this.doc, "FormsCheckLamp", "yellowLampLit");

        // Console buttons.
        this.programStartBtn = new PanelButton(this.doc, "ProgramStartBtn", "greenButtonDown");
        this.immStopBtn = new PanelButton(this.doc, "ImmStopBtn", "redButtonDown");
        this.programStopBtn = new PanelButton(this.doc, "ProgramStopBtn", "redButtonDown");
        this.resetBtn = new PanelButton(this.doc, "ResetBtn", "blueButtonDown");
        this.loadIARBtn = new PanelButton(this.doc, "LoadIARBtn", "blueButtonDown");
        this.programLoadBtn = new PanelButton(this.doc, "ProgramLoadBtn", "blueButtonDown");

        // Console Data Entry switches.
        const switchTable = this.$$("DataSwitchTable");
        const switchCells = switchTable.tBodies[0].rows[1].cells;
        var switchMask = this.config.getNode("ControlPanel.dataEntrySwitchMask") & 0xFFFF;
        p.dataEntrySwitchMask = switchMask;
        this.dataEntrySwitches = new Array(16);
        for (var i=15; i>=0; --i) {
            this.dataEntrySwitches[i] = new SimpleToggleSwitch(switchCells[i], this.doc, `EntrySwitch_${i}`);
            this.dataEntrySwitches[i].set(switchMask & 1);
            switchMask >>= 1;
        }

        // Console Mode Switch
        const modeCaptions = [
                "SS", "SMC", "INT<br>RUN", "RUN", "SI", "DISP", "LOAD"];
        const modePositions = [];
        for (let a=-120; a<=120; a+=40) {
            modePositions.push(a);
        }

        p.modeSwitch = this.config.getNode("ControlPanel.modeSwitch");
        this.modeSwitch = new ConsoleModeSwitch(this.$$("ModeSwitchDiv"),
                "ModeSwitch", p.modeSwitch, modePositions, modeCaptions);

        // Event Registration.
        window.document.addEventListener("visibilitychange", this.boundChangeVisibility);
        this.window.addEventListener("beforeunload", this.boundBeforeUnload);
        this.window.addEventListener("unload", this.boundPanelUnload);
        this.modeSwitch.setChangeListener(this.boundModeSwitchClick);
        this.$$("DataSwitchTable").addEventListener("click", this.boundDataSwitchClick);
        this.powerSwitch.removeClickEvent();
        this.powerSwitch.addEventListener("dblclick", this.boundShutDown);
        this.alarmSwitch.addEventListener("click", this.boundControlSwitchClick);
        this.keyboardSwitch.addEventListener("click", this.boundControlSwitchClick);
        this.programStartBtn.addEventListener("click", this.boundControlSwitchClick);
        this.immStopBtn.addEventListener("click", this.boundControlSwitchClick);
        this.programStopBtn.addEventListener("click", this.boundControlSwitchClick);
        this.resetBtn.addEventListener("click", this.boundControlSwitchClick);
        this.loadIARBtn.addEventListener("click", this.boundControlSwitchClick);
        this.programLoadBtn.addEventListener("click", this.boundControlSwitchClick);
        this.$$("IBMLogo").addEventListener("dblclick", this.boundOpenDebugPanel);

        // Power up and initialize the system.
        this.window.setTimeout(() => {
            this.powerSwitch.set(1)
            //p.powerUp();
            this.window.setTimeout(() => {      // wait for the DC power supplies...
                this.intervalToken = this.window.setTimeout(this.boundUpdatePanel, ControlPanel.displayRefreshPeriod);
            }, 1500);
        }, 1000);

        // Recalculate scaling and offsets after initial window resize.
        this.config.restoreWindowGeometry(this.window,
                this.innerWidth, this.innerHeight, this.windowLeft, this.windowTop);
    }

    /**************************************/
    openDebugPanel(ev) {
        /* Opens the DebugPanelDiv and wires up its events */
        const p = this.context.processor;
        const MM = p.MM;
        const memSize = p.envir.memorySize;

        //----------------------------
        const formatDumpHeader = (dumpType) => {
            /* Formats the current state of the system as a string and returns
            the string */
            const config = p.context.config.configData;
            let line = "";
            let text = "";

            const putLine = (line) => {
                text += line + "\n";
            };

            putLine(`// retro-1130 ${dumpType} Dump - ${(new Date()).toString()}`);
            putLine("");


            putLine(line.slice(0, -1));
            return text;
        };

        //----------------------------
        const formatMemDump = (putLine) => {
            /* Formats the contents of memory in MemDump format and outputs it
            through the putLine() function parameter */
            const dpl = 50;             // digits per line
            const xtra = Math.floor((dpl-1)/10) + 9;    // overhead chars on digit line
            let addr = 0;               // current memory address
            let alpha = "";             // alpha interpretation of digit pairs
            let digit = 0;              // current memory digit
            let digits = dpl;           // digits on current line
            let flagLine = "";          // formatting line for digit flags
            let lastDigit = 0;          // prior digit output
            let line = "";              // line assembly buffer
            let lineAddr = 0;           // address of start of line
            let pair = MM[0];           // current memory cell digit pair
            let state = 0;              // FSA state variable
            let zeroes = 0;             // count of contiguous zero digits

            const pairMask = ((Register.notParityMask << Register.digitBits) | Register.notParityMask);

            const startLine = (addr) => {
                line = addr.toString().padStart(5, "0") + ": ";
                lineAddr = addr;
                digits = 0;
                alpha = "";
                flagLine = (" ").repeat(line.length);
            };

            const endLine = () => {
                putLine(flagLine);
                if (alpha.length) {
                    putLine(line.padEnd(dpl+xtra, " ") + "// " + alpha);
                } else {
                    putLine(line);
                }
            };

            const putDigit = (digit) => {
                line += (digit & Register.bcdMask).toString(16).toUpperCase();
                flagLine += (digit & Register.flagMask) ? "_" : " ";
                if (digits & 1) {
                    alpha += Envir.alphaGlyphs[(lastDigit & Register.bcdMask)*16 + (digit & Register.bcdMask)];
                }

                lastDigit = digit;
                ++digits;
                if (digits%10 == 0) {
                    flagLine += " ";
                    line += " ";
                }
            };

            while (addr < memSize) {
                pair = MM[addr >> 1];
                if ((pair & pairMask) == 0) {
                    zeroes += 2;                // count contiguous unflagged zeroes
                } else {
                    // Fill in any unflagged zeros that will fit on the line.
                    while (zeroes && digits < dpl) {
                        putDigit(0);
                        --zeroes;
                    }

                    // If there are remaining zeroes, skip to the line with the current address.
                    if (zeroes) {
                        endLine();
                        if (zeroes >= dpl) {    // at least one line of zeroes
                            putLine("");
                            putLine("");
                        }

                        zeroes = 0;
                        startLine(Math.floor(addr/dpl)*dpl);
                        while (lineAddr+digits < addr) {// output any leading zeroes
                            putDigit(0);
                        }
                    }

                    // Output the current non-zero digit pair, starting a new line as needed.
                    if (digits >= dpl) {
                        endLine();
                        startLine(addr);
                    }

                    putDigit((pair >> Register.digitBits) & Register.notParityMask);
                    putDigit(pair & Register.notParityMask);
                }

                // Increment memory address.
                addr += 2;
            }

            if (digits) {
                endLine();
            }

            putLine("");
            putLine("// End Memory Dump");
        };

        //----------------------------
        const buildMemDumpView = (ev) => {
            /* Handles the onLoad event for the MemDump view pop-up window and
            populates the window with the MemDump */
            const doc = ev.target;
            const win = doc.defaultView;
            const text = doc.getElementById("Paper");
            const title = "retro-1130 Memory Dump";

            const putLine = (line) => {
                text.appendChild(doc.createTextNode(line.trimEnd() + "\n"));
            };

            doc.title = title;
            win.moveTo((screen.availWidth-win.outerWidth)/2, (screen.availHeight-win.outerHeight)/2);
            putLine(formatDumpHeader("Memory Dump"));
            formatMemDump(putLine);
        };

        //----------------------------
        const initiateMemDumpView = (ev) => {
            /* Formats the contents of core memory to a pop-up window, from which the
            user can copy/save/print it as they desire */
            const title = "retro-1130 Memory Dump";

            openPopup(this.window, "./FramePaper.html", "",
                    "scrollbars,resizable,width=700,height=500", this, buildMemDumpView);
            closeDebugPanel(ev);
        };

        //----------------------------
        const toggleTracing = (ev) => {
            /* Handle the click event on the Trace Execution check box */

            p.tracing = ev.target.checked;
            if (p.tracing) {
                console.log(`<Tracing On> ${Date()}`);
            } else {
                console.log(`<Tracing Off> ${Date()}`);
            }
        };

        //----------------------------
        const closeDebugPanel = (ev) => {
            /* Unwires the local events and closes the debug panel */

            this.$$("DebugCloseBtn").removeEventListener("click", closeDebugPanel);
            this.$$("TracingCheck").removeEventListener("click", toggleTracing);
            this.$$("MemoryDumpBtn").removeEventListener("click", initiateMemDumpView);
            this.$$("DebugPanelDiv").style.display = "none";
        };

        //----------------------------
        this.$$("StatsViewCheck").checked = this.statsView;
        this.$$("TracingCheck").checked = p.tracing;

        this.$$("DebugPanelDiv").style.display = "block";
        this.$$("TracingCheck").addEventListener("click", toggleTracing);
        this.$$("MemoryDumpBtn").addEventListener("click", initiateMemDumpView);
        this.$$("DebugCloseBtn").addEventListener("click", closeDebugPanel);
    }

    /**************************************/
    emergencyOffClick(ev) {
        /* Handles the don't-you-dare-do-this double-click of the Emergency Off switch */
        const p = this.context.processor;

        this.window.clearTimeout(this.intervalToken);
        p.enterManual();
        p.manualReset();
        p.powerDown();
        this.powerReadyLamp.set(0);
        this.powerOnLamp.set(0);
        this.updatePanel();
        this.$$("AlarmSound").volume = 1.0;
        this.$$("AlarmSound").play();
    }

    /**************************************/
    updatePanel() {
        /* Updates the panel registers and flip-flops from processor state */
        const p = this.context.processor;

        if (!p) {
            return;                     // probably got caught in a shutdown
        } else {
            const eTime = p.envir.eTime;
            if (eTime - this.lastETime <= ControlPanel.lampFreezeThreshold) {
                p.updateLampGlow(1);    // Processor is not executing: freeze lamps
            } else {
                this.lastETime = eTime;
                p.updateLampGlow(0);
            }
        }

        // Main Panel registers.                                // Main Panel registers.
        this.IReg.updateLampGlow(p.regI.glow);
        this.MReg.updateLampGlow(p.regM.glow);
        this.BReg.updateLampGlow(p.regB.glow);
        this.DReg.updateLampGlow(p.regD.glow);
        this.AReg.updateLampGlow(p.regA.glow);
        this.QReg.updateLampGlow(p.regQ.glow);

        this.TReg.updateLampGlow(p.regT.glow);
        this.ORReg.updateLampGlow(p.regOR.glow);
        this.ILReg.updateLampGlow(p.regIL.glow);
        this.CEReg.updateLampGlow(p.regCE.glow);
        this.CCReg.updateLampGlow(p.regCC.glow);

        // Execution State flip-flops.
        this.I1FF.set(p.ffI1.glow);
        this.I2FF.set(p.ffI2.glow);
        this.IXFF.set(p.ffIX.glow);
        this.IAFF.set(p.ffIA.glow);
        this.E1FF.set(p.ffE1.glow);
        this.E2FF.set(p.ffE2.glow);
        this.E3FF.set(p.ffE3.glow);
        this.X7FF.set(p.ffX7.glow);

        // Operation flip-flops.
        this.F5FF.set(p.ffF5.glow);
        this.T6FF.set(p.regTag.glow[0]);
        this.T7FF.set(p.regTag.glow[1]);
        this.M8FF.set(p.ffM8.glow);
        this.M9FF.set(p.ffM9.glow);

        this.P1FF.set(p.ffP1.glow);
        this.P2FF.set(p.ffP2.glow);
        this.WFF.set(p.ffW.glow);
        this.ADDFF.set(p.ffADD.glow);
        this.ACFF.set(p.ffAC.glow);
        this.SCFF.set(p.ffSC.glow);

        this.XR1FF.set(p.ffXR1.glow);
        this.XR2FF.set(p.ffXR2.glow);
        this.XR3FF.set(p.ffXR3.glow);

        this.ASFF.set(p.ffAS.glow);
        this.TCFF.set(p.ffTC.glow);
        this.ZRFF.set(p.ffZR.glow);

        this.CFF.set(p.ffC.glow);
        this.OFF.set(p.ffO.glow);

        // Synchronous Communication Adapter flip-flops.
        this.RDYFF.set(p.ffRDY.glow);
        this.ABLFF.set(p.ffABL.glow);
        this.RECFF.set(p.ffREC.glow);
        this.TSMFF.set(p.ffTSM.glow);
        this.BFRFF.set(p.ffBFR.glow);
        this.CLXFF.set(p.ffCLX.glow);
        this.DIFF.set(p.ffDI.glow);
        this.CPFF.set(p.ffCP.glow);

        // Console Status lamps.
        this.spare1Lamp = new ColoredLamp(this.doc, "Spare1Lamp", "whiteLampLit");
        this.diskUnlockLamp = new ColoredLamp(this.doc, "DiskUnlockLamp", "whiteLampLit");
        this.fileReadyLamp = new ColoredLamp(this.doc, "FileReadyLamp", "greenLampLit");
        this.runLamp = new ColoredLamp(this.doc, "RunLamp", "greenLampLit");
        this.parityCheckLamp = new ColoredLamp(this.doc, "ParityCheckLamp", "redLampLit");
        this.kbSelectLamp = new ColoredLamp(this.doc, "KBSelectLamp", "whiteLampLit");
        this.formsCheckLamp = new ColoredLamp(this.doc, "FormsCheckLamp", "yellowLampLit");

        // Run-time Performance Stats Tables.
        if (this.statsView) {
            const now = performance.now();
            let runTime = p.runTime;
            while (runTime < 0) {
                runTime += now;
            }

            this.$$("AvgDelay").textContent =       p.avgThrottleDelay.toFixed(2);
            this.$$("AvgDelayDelta").textContent =  p.avgThrottleDelta.toFixed(2);
            this.$$("TotalRunTime").textContent =   (runTime/1000).toFixed(2);
            if (runTime != this.lastRunTime) {
                this.avgInstructionRate = this.avgInstructionRate*(1-ControlPanel.displayAlpha) +
                        ((p.instructionCount-this.lastInstructionCount)/
                            ((runTime-this.lastRunTime)/1000))*ControlPanel.displayAlpha;
                this.$$("AvgInstructionRate").textContent = this.avgInstructionRate.toFixed(2);
                this.lastRunTime = runTime;
                this.lastInstructionCount = p.instructionCount;
            }
        }

        this.intervalToken = this.window.setTimeout(this.boundUpdatePanel, ControlPanel.displayRefreshPeriod);
    }

    /**************************************/
    controlSwitchClick(ev) {
        /* Event handler for the control fames' switch/button controls */
        let e = ev.currentTarget;

        const p = this.context.processor;

        switch (e.id) {
        case "AlarmSwitch":
            this.config.putNode("ControlPanel.alarmSwitch", this.alarmSwitch.state);
            p.alarmSwitch = this.alarmSwitch.state;
            console.debug("Alarm Switch:       ", this.alarmSwitch.state);
            break;
        case "KeyboardSwitch":
            this.config.putNode("ControlPanel.keyboardSwitch", this.keyboardSwitch.state);
            p.keyboardSwitch = this.keyboardSwitch.state;
            console.debug("Keyboard Switch:    ", this.keyboardSwitch.state);
            break;
        case "ProgramStartBtn":
            // TBD
            console.debug("Program Start Button");
            break;
        case "ImmStopBtn":
            // TBD
            console.debug("Imm Stop Button");
            break;
        case "ProgramStopBtn":
            // TBD
            console.debug("Program Stop Button");
            break;
        case "ResetBtn":
            // TBD
            console.debug("Reset Button");
            break;
        case "LoadIARBtn":
            // TBD
            console.debug("Load IAR Button");
            break;
        case "ProgramLoadBtn":
            // TBD
            console.debug("Program Load Button");
            break;
        }
    }

    /**************************************/
    dataSwitchClick(ev) {
        /* Event handler for the console data entry switches */
        const id = ev.target.id;
        var switchMask = 0;

        if (id.startsWith("EntrySwitch_")) {
            for (var i=0; i<16; ++i) {
                switchMask = (switchMask << 1) | this.dataEntrySwitches[i].state;
            }

            this.config.putNode("ControlPanel.dataEntrySwitchMask", switchMask);
            this.context.processor.dataEntrySwitchMask = switchMask;
            console.debug("Data Switches:      ", switchMask.toString(2).padStart(16, "0"));
        }
    }

    /**************************************/
    modeSwitchClick(position) {
        /* Handler for changes in the MARS Selector knob position */

        this.context.processor.modeSwitch = position;
        this.config.putNode("ControlPanel.modeSwitch", position);
        console.debug("Mode Switch:        ", position);
    }

    /**************************************/
    startEmulationSlowdown() {
        /* Called when a window visibility change event indicates the emulation
        may be throttled by the browser */

        if (this.emulationSlowed) {
            throw new Error("<ERROR> Slowdown requested during slowdown state");
        } else {
            this.emulationSlowed = true;
            this.slowdownStartStamp = performance.now();
            this.context.startEmulationSlowdown(this.slowdownStartStamp);
            this.context.processor.startEmulationSlowdown(this.slowdownStartStamp);
            console.debug(`<Emulation slowdown started>  stamp=${this.slowdownStartStamp}`);
            clearTimeout(this.intervalToken);           // stop Control Panel refresh
            this.intervalToken = 0;                     // reset the token
            this.$$("ThrottlingOverlayDiv").style.display = "block";
        }
    }

    /**************************************/
    endEmulationSlowdown() {
        /* Called when a window visibility change event indicates the emulation
        has resumed nomal-speed operation */

        if (!this.emulationSlowed) {
            throw new Error("<ERROR> Slowdown ended when not in a slowed state");
        } else {
            const now = performance.now();
            const deltaTime = now - this.slowdownStartStamp;
            this.emulationSlowed = false;
            this.context.endEmulationSlowdown(this.slowdownStartStamp, deltaTime);
            this.context.processor.endEmulationSlowdown(this.slowdownStartStamp, deltaTime);
            console.debug(`<Emulation slowdown ended> stamp=${now}, delta=${deltaTime} ms`);
            this.$$("ThrottlingOverlayDiv").style.display = "none";
            if (this.intervalToken == 0) {
                this.intervalToken = this.window.setTimeout(this.boundUpdatePanel, ControlPanel.displayRefreshPeriod);
            }
        }
    }

    /**************************************/
    changeVisibility(ev) {
        /* Called when the visibilitychange event fires to report a change in
        the visibility of the Home page window. This indicates the the browser
        may soon severely slow down the application */
        const doc = window.document;
        const state = doc.visibilityState;

        console.debug(`<Visibility Change> visibility=${state}, slowed=${this.emulationSlowed}`);
        if (state == "hidden") {
            if (!this.emulationSlowed) {
                this.startEmulationSlowdown();
            }
        } else {
            if (this.emulationSlowed) {
                this.endEmulationSlowdown();
            }
        }
    }

    /**************************************/
    beforeUnload(ev) {
        const msg = "Closing this window will make the panel unusable.\n" +
                    "Suggest you stay on the page and minimize this window instead";

        ev.preventDefault();
        ev.returnValue = msg;
        return msg;
    }

    /**************************************/
    panelUnload(ev) {
        /* Event handler for the window unload event */

        this.shutDown();
    }

    /**************************************/
    shutDown() {
        /* Shuts down the panel */

        if (this.intervalToken) {
            this.window.clearTimeout(this.intervalToken);
            this.intervalToken = 0;
        }

        this.powerSwitch.set(0);
        this.window.setTimeout(() => {
            this.modeSwitch.removeChangeListener(this.boundModeSwitchClick);
            this.$$("DataSwitchTable").removeEventListener("click", this.boundDataSwitchClick);
            this.powerSwitch.removeEventListener("dblclick", this.boundShutDown);
            this.alarmSwitch.removeEventListener("click", this.boundControlSwitchClick);
            this.keyboardSwitch.removeEventListener("click", this.boundControlSwitchClick);
            this.programStartBtn.removeEventListener("click", this.boundControlSwitchClick);
            this.immStopBtn.removeEventListener("click", this.boundControlSwitchClick);
            this.programStopBtn.removeEventListener("click", this.boundControlSwitchClick);
            this.resetBtn.removeEventListener("click", this.boundControlSwitchClick);
            this.loadIARBtn.removeEventListener("click", this.boundControlSwitchClick);
            this.programLoadBtn.removeEventListener("click", this.boundControlSwitchClick);
            ////this.$$("AlarmSound").pause();
            this.$$("IBMLogo").removeEventListener("dblClick", this.boundOpenDebugPanel);
            this.config.putWindowGeometry(this.window, "ControlPanel");
            this.window.removeEventListener("beforeunload", this.boundBeforeUnload);
            this.window.removeEventListener("unload", this.boundPanelUnload);
            window.document.removeEventListener("visibilitychange", this.boundChangeVisibility);
            this.context.systemShutDown();
            this.window.setTimeout(() => {
                this.window.close();
            }, 500);
        }, 1500);
    }
} // class ControlPanel
