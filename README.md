# retro-1130

## _U N D E R   C O N S T R U C T I O N_

_Web-based emulator and operating environment for the IBM 1130 computer system._

The IBM 1130 was a mid-1960s transistorized, binary, 16-bit, magnetic-core memory computer system designed primarily as an inexpensive solution for scientific, engineering, and educational applications. The same architecture was the basis for the IBM 1800 process-control computer system. The 1130 was initially released in 1965 and continued to be used into the 1970s. A total of about 10,000 systems were produced.

The 1130 was more or less a typical 16-bit minicomputer of the time, although it supported more robust IBM punched card and printer peripherals than most minis. Memory capacity ranged from 4K to 32K words having memory cycle times of either 2.2 or 3.6 microseconds. Most models had an in-built 2310 disk cartridge drive that supported 512K words of storage. Up to four additional 2310 drives or two 2311 drives (storing 2560K words each) could be attached to the system, although additional 2310 and 2311 drives could not be mixed.

The CPU supported only 16-bit, twos-complement integer arithmetic, with addition and subtraction also supporting double-precision integers. Floating-point arithmetic was provided through software subroutines. Instructions were either one or two words long. The system supported three index registers, which occupied locations 1-3 in core memory (the IBM 1800 had hardware index registers, though). The CPU also supported indirect addressing, which could be combined with indexing. Indexing was done before indirection.

Input/Output operations took two forms, depending on the device. For slower-speed devices, each character transfer generated an interrupt, which the CPU had a limited amount of time to service. Faster devices could transfer data directly to and from memory using a CPU cycle-stealing mechanism.

The 1130 had a vast collection of IBM-supplied and user-written software. Most programming was done using assembly language or FORTRAN IV. For systems with disk drives, there was a batch operating system known as DMS (Disk Monitor System). There was also an interactive system, TSO (Time Sharing Option), and an APL environment. Third parties developed software to support FORTH and LISP. In fact, Charles Moore developed the initial version of FORTH on an 1130.

The main goals of this project are creation of a web browser-based emulator for the 1130 and recovery of as much software for the system as we are able to find.

The contents of this project are licensed under the [MIT License](http://www.opensource.org/licenses/mit-license.php).

| Related Sites | URL |
| ------------- | ----- |
| Emulator hosting site | http://www.phkimpel.us/IBM-1130/ |
| Project Wiki | https://github.com/pkimpel/retro-1130/wiki/ |
<!-- | Project Blog | https://retro-emulation.blogspot.com/ | -->
| 1130 Documents at bitsavers | http://bitsavers.org/pdf/ibm/1130/ |
| 1130 Software at bitsavers | http://www.bitsavers.org/bits/IBM/1130/ |
| 1130 Wikipedia page | https://en.wikipedia.org/wiki/IBM_1130 |
