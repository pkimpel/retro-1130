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
////import {MARSelectorKnob} from "./MARSelectorKnob.js";
import {PanelButton} from "./PanelButton.js";
import {SimpleToggleSwitch} from "./SimpleToggleSwitch.js";

class ControlPanel {

    // Static class properties

    static displayAlpha = 0.01;         // running average decay factor
    static displayRefreshPeriod = 50;   // ms
    static lampFreezeThreshold = FlipFlop.lampPersistence*2;
    static offSwitchImage = "./resources/ToggleLargeDown.png";
    static onSwitchImage = "./resources/ToggleLargeUp.png";
    static powerBtnOnImage = "./resources/PowerSwitchOn.png";
    static powerBtnOffImage = "./resources/PowerSwitchOff.png";
    static windowHeight = 658;          // window innerHeight, pixels
    static windowWidth = 1516;          // window innerWidth, pixels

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

        this.boundUpdatePanel = this.updatePanel.bind(this);
        this.boundMARSelectorChange = this.marSelectorChange.bind(this);
        this.boundBeforeUnload = this.beforeUnload.bind(this);
        this.boundChangeVisibility = this.changeVisibility.bind(this);
        this.boundControlSwitchClick = this.controlSwitchClick.bind(this);
        this.boundOpenDebugPanel = this.openDebugPanel.bind(this);
        this.boundEmergencyOffClick = this.emergencyOffClick.bind(this);
        this.boundPanelUnload = this.panelUnload.bind(this);
        this.boundShutDown = this.shutDown.bind(this);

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

        // Main Panel register and flip-flop lamps.
        this.IReg = new PanelRegister(this.doc, "IR", 1, 15);
        this.MReg = new PanelRegister(this.doc, "MR", 1, 15);
        this.BReg = new PanelRegister(this.doc, "BR", 0, 15);
        this.DReg = new PanelRegister(this.doc, "DR", 0, 15);
        this.AReg = new PanelRegister(this.doc, "AR", 0, 15);
        this.QReg = new PanelRegister(this.doc, "QR", 0, 15);

        this.TReg =  new PanelRegister(this.doc, "T",  0, 7);
        this.ORReg = new PanelRegister(this.doc, "OR", 0, 4);
        this.CEReg = new PanelRegister(this.doc, "CE", 0, 7);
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
        this.IF5FF = new PanelLamp(this.doc, "IF5");
        this.IT6FF = new PanelLamp(this.doc, "IT6");
        this.IY7FF = new PanelLamp(this.doc, "IY7");
        this.IM8FF = new PanelLamp(this.doc, "IM8");
        this.IM9FF = new PanelLamp(this.doc, "IM9");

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

        // Synchronous Communication Adapter flip-flops.
        this.RDYFF = new PanelLamp(this.doc, "RDY");
        this.ABLFF = new PanelLamp(this.doc, "ABL");
        this.RECFF = new PanelLamp(this.doc, "REC");
        this.TSMFF = new PanelLamp(this.doc, "TSM");
        this.BFRFF = new PanelLamp(this.doc, "BFR");
        this.CLXFF = new PanelLamp(this.doc, "CLX");
        this.DIFF =  new PanelLamp(this.doc, "DI");
        this.CPFF =  new PanelLamp(this.doc, "CP");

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

        // Console Entry switches.
        const switchTable = this.$$("ConsoleSwitchTable");
        const switchCells = switchTable.tBodies[0].rows[1].cells;
        this.entrySwitches = new Array(16);
        for (var i=0; i<16; ++i) {
            this.entrySwitches[i] = new SimpleToggleSwitch(switchCells[i], this.doc, `EntrySwitch_${i}`);
        }


        // Console switches.
        //      AlarmSwitch
        //      PowerSwitch
        //      KeyboardSwitch


        /***********
        // MAR Selector Switch
        let marCaptions = [
                "OR-1", "OR-2", "OR-3", "OR-4", "OR-5", "CR-1",
                "PR-1", "PR-2", "IR-1", "IR-2", "IR-3", "IR-4"];
        let marPositions = [];
        for (let a=0; a<360; a+=30) {
            marPositions.push((a+315)%360);
        }

        p.marSelectorKnob = this.config.getNode("ControlPanel.MARSelSW");
        this.marSelectorKnob = new MARSelectorKnob(this.$$("MARSelectorDiv"),
                "MARSelectorCupDiv", p.marSelectorKnob, marPositions, marCaptions);
        **********/


        /**********
        // Operator Control Panel Buttons & Lamps
        panel = this.$$("IndicatorButtonPanel");
        this.powerOnLamp = new ColoredLamp(panel, null, null, "PowerOnLamp", "POWER<br>ON", "panel greenLamp", "panel greenLamp greenLit");
        this.powerReadyLamp = new ColoredLamp(panel, null, null, "PowerReadyLamp", "POWER<br>READY", "panel whiteLamp", "panel whiteLamp whiteLit");
        this.thermalLamp = new ColoredLamp(panel, null, null, "ThermalLamp", "THERMAL", "panel orangeLamp", "panel orangeLamp orangeLit");
        this.writeInterlockLamp = new ColoredLamp(panel, null, null, "WriteInterlockLamp", "WRITE<br>INTERLOCK", "panel orangeLamp", "panel orangeLamp orangeLit");
        this.readInterlockLamp = new ColoredLamp(panel, null, null, "ReadInterlockLamp", "READ<br>INTERLOCK", "panel orangeLamp", "panel orangeLamp orangeLit");
        this.saveLamp = new ColoredLamp(panel, null, null, "SaveLamp", "SAVE", "panel whiteLamp", "panel whiteLamp whiteLit");
        this.twprSelectLamp = new ColoredLamp(panel, null, null, "TypewriterSelectLamp", "TWPR<br>SELECT", "panel whiteLamp", "panel whiteLamp whiteLit");
        this.RFE1Lamp = new ColoredLamp(panel, null, null, "RFE1Lamp", "&nbsp;", "panel whiteLamp", "panel whiteLamp whiteLit");
        this.RFE2Lamp = new ColoredLamp(panel, null, null, "RFE2Lamp", "&nbsp;", "panel whiteLamp", "panel whiteLamp whiteLit");
        this.RFE3Lamp = new ColoredLamp(panel, null, null, "RFE3Lamp", "&nbsp;", "panel whiteLamp", "panel whiteLamp whiteLit");
        this.automaticLamp = new ColoredLamp(panel, null, null, "AutomaticLamp", "AUTOMATIC", "panel whiteLamp", "panel whiteLamp whiteLit");
        this.manualLamp = new ColoredLamp(panel, null, null, "ManualLamp", "MANUAL", "panel whiteLamp", "panel whiteLamp whiteLit");
        this.checkStopLamp = new ColoredLamp(panel, null, null, "CheckStopLamp", "CHECK<br>STOP", "panel orangeLamp", "panel orangeLamp orangeLit");
        **********/

        this.$$("EmulatorVersion").textContent = Version.retro1130Version;
        window.document.addEventListener("visibilitychange", this.boundChangeVisibility);
        this.window.addEventListener("beforeunload", this.boundBeforeUnload);
        this.window.addEventListener("unload", this.boundPanelUnload);
        ////this.$$("OperatorContainer").addEventListener("click", this.boundControlSwitchClick);
        ////this.powerBtn.addEventListener("dblclick", this.boundControlSwitchClick);
        ////this.marSelectorKnob.setChangeListener(this.boundMARSelectorChange);
        ////this.$$("EmergencyOffSwitch").addEventListener("dblclick", this.boundEmergencyOffClick);
        this.$$("IBMLogo").addEventListener("dblclick", this.boundOpenDebugPanel);

        /**********
        // Power up and initialize the system.
        this.powerOnLamp.set(0);
        this.powerReadyLamp.set(0);
        this.window.setTimeout(() => {
            this.powerBtn.src = ControlPanel.powerBtnOnImage;
            p.powerUp();
            this.$$("PowerOnLampFX").classList.add("powerUp");
            this.window.setTimeout(() => {      // wait for the DC power supplies...
                p.gatePOWER_READY.value = 1;
                this.$$("PowerOnLampFX").classList.remove("powerUp");
                this.powerOnLamp.set(1);
                this.powerReadyLamp.set(1);
                this.intervalToken = this.window.setTimeout(this.boundUpdatePanel, ControlPanel.displayRefreshPeriod);
            }, 4000);
        }, 500);
        **********/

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
        this.$$("RegisterViewCheck").checked = this.registerView;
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

        // Register View & Delay Stats Tables **DEBUG**
        if (this.registerView) {
            this.$$("ViewOR1").textContent = p.regOR1.toBCDString();
            this.$$("ViewOR2").textContent = p.regOR2.toBCDString();
            this.$$("ViewOR3").textContent = p.regOR3.toBCDString();
            this.$$("ViewOR4").textContent = p.regOR4.toBCDString();
            this.$$("ViewOR5").textContent = p.regOR5.toBCDString();
            this.$$("ViewCR1").textContent = p.regCR1.toBCDString();
            this.$$("ViewMAR").textContent = p.regMAR.toBCDString();
            this.$$("ViewIR1").textContent = p.regIR1.toBCDString();
            this.$$("ViewIR2").textContent = p.regIR2.toBCDString();
            this.$$("ViewIR3").textContent = p.regIR3.toBCDString();
            this.$$("ViewIR4").textContent = p.regIR4.toBCDString();
            this.$$("ViewPR1").textContent = p.regPR1.toBCDString();
            this.$$("ViewPR2").textContent = p.regPR2.toBCDString();
            this.$$("ViewXBR").textContent = p.regXBR.toBCDString();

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
        /* Event handler for the pane's switch controls */
        let e = ev.target;
        let modifyClicked = false;      // MODIFY button was pressed this time
        let resetClicked = false;       // RESET button was pressed this time


        /**********
        const p = this.context.processor;

        if (e.tagName == "IMG" && e.parentElement.id.endsWith("Switch")) {
            e = e.parentElement;        // adjust for clicking image of ToggleSwitch objects
        }

        switch (e.id) {
        case "PowerBtn":
            if (ev.type == "dblclick") {
                this.shutDown();
            }
            break;
        case "ResetBtn":
            p.manualReset();
            break;
        case "ModifyBtn":
            modifyClicked = true;
            this.modifyLatch = 1;
            this.modifyBtn.setButtonDown();     // show that it's now armed
            break;
        case "CheckResetBtn":
            if (!this.modifyLatch) {
                p.checkReset();
            } else {
                p.enableMemoryClear();
                this.modifyBtn.setButtonUp();   // clear the armed appearance
            }
            break;
        case "DisplayMARBtn":
            p.displayMAR();
            break;
        case "SaveBtn":
            p.saveIR1();
            break;
        case "InsertBtn":
            p.insert(false);
            break;
        case "ReleaseBtn":
            p.release();
            break;
        case "StartBtn":
            p.start();
            break;
        case "StopSIEBtn":
            p.stopSIE();
            break;
        case "StopSCEBtn":
            p.stopSCE();
            break;
        case "Dummy1Switch":            // non-functional, just turn it back off
            this.dummy1Switch.flip();
            this.window.setTimeout(() => {this.dummy1Switch.flip()}, 250);
            break;
        case "DiskStopSwitch":
            this.diskStopSwitch.flip();
            this.config.putNode("ControlPanel.DiskStopSW", this.diskStopSwitch.state);
            p.diskStopSwitch = this.diskStopSwitch.state;
            p.verifyCheckStop();
            break;
        case "ParityStopSwitch":
            this.parityStopSwitch.flip();
            this.config.putNode("ControlPanel.ParityStopSW", this.parityStopSwitch.state);
            p.parityStopSwitch = this.parityStopSwitch.state;
            p.verifyCheckStop();
            break;
        case "IOStopSwitch":
            this.ioStopSwitch.flip();
            this.config.putNode("ControlPanel.IOStopSW", this.ioStopSwitch.state);
            p.ioStopSwitch = this.ioStopSwitch.state;
            p.verifyCheckStop();
            break;
        case "OflowStopSwitch":
            this.oflowStopSwitch.flip();
            this.config.putNode("ControlPanel.OflowStopSW", this.oflowStopSwitch.state);
            p.oflowStopSwitch = this.oflowStopSwitch.state;
            p.verifyCheckStop();
            break;
        case "Program1Switch":
            this.program1Switch.flip();
            this.config.putNode("ControlPanel.Program1SW", this.program1Switch.state);
            p.program1Switch = this.program1Switch.state;
            break;
        case "Program2Switch":
            this.program2Switch.flip();
            this.config.putNode("ControlPanel.Program2SW", this.program2Switch.state);
            p.program2Switch = this.program2Switch.state;
            break;
        case "Program3Switch":
            this.program3Switch.flip();
            this.config.putNode("ControlPanel.Program3SW", this.program3Switch.state);
            p.program3Switch = this.program3Switch.state;
            break;
        case "Program4Switch":
            this.program4Switch.flip();
            this.config.putNode("ControlPanel.Program4SW", this.program4Switch.state);
            p.program4Switch = this.program4Switch.state;
            break;
        }

        **********/
    }

    /**************************************/
    marSelectorChange(position) {
        /* Handler for changes in the MARS Selector knob position */

        this.context.processor.marSelectorKnob = position;
        this.config.putNode("ControlPanel.MARSelSW", position);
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
            ////this.context.processor.startEmulationSlowdown(this.slowdownStartStamp);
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
            ////this.context.processor.endEmulationSlowdown(this.slowdownStartStamp, deltaTime);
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

        ////this.powerBtn.src = ControlPanel.powerBtnOffImage;
        ////this.powerReadyLamp.set(0);
        ////this.powerOnLamp.set(0);
        ////this.$$("PowerOnLampFX").classList.add("powerDown");
        this.window.setTimeout(() => {
            ////this.$$("PowerOnLampFX").classList.remove("powerDown");
            ////this.$$("OperatorContainer").removeEventListener("click", this.boundControlSwitchClick);
            ////this.powerBtn.removeEventListener("dblclick", this.boundControlSwitchClick);
            ////this.marSelectorKnob.removeChangeListener(this.boundMARSelectorChange);
            ////this.$$("EmergencyOffSwitch").removeEventListener("dblclick", this.boundEmergencyOffClick);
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
        }, 2000);
    }
} // class ControlPanel
