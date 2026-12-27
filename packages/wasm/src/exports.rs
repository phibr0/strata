//! The plain functions JavaScript calls. index.ts declares the same list.

use crate::{Buckets, Reducer};
use core::alloc::{GlobalAlloc, Layout};
use core::arch::wasm32::{memory_grow, memory_size, unreachable};
use core::cell::UnsafeCell;
use core::ptr::null_mut;

/// WASM without threads runs one call at a time, so nothing can race.
struct Single<T>(UnsafeCell<T>);
unsafe impl<T> Sync for Single<T> {}

static REDUCER: Single<Reducer> = Single(UnsafeCell::new(Reducer::new()));

fn with(run: impl FnOnce(&mut Reducer)) -> usize {
    // SAFETY: see `Single`; no export calls another one.
    let reducer = unsafe { &mut *REDUCER.0.get() };
    run(reducer);
    reducer.out.len()
}

#[unsafe(no_mangle)]
extern "C" fn reserve(lane: usize, rows: usize, wide: bool) -> *mut u8 {
    let mut address = null_mut();
    with(|reducer| address = reducer.reserve(lane, rows, wide));
    address
}

#[unsafe(no_mangle)]
extern "C" fn frame(x_origin: f64, x_scale: f64, y_origin: f64, y_scale: f64) {
    with(|reducer| reducer.frame([x_origin, x_scale], [y_origin, y_scale]));
}

#[unsafe(no_mangle)]
extern "C" fn output() -> *const f32 {
    let mut address = null_mut();
    with(|reducer| address = reducer.out.as_mut_ptr());
    address
}

#[unsafe(no_mangle)]
extern "C" fn lttb(size: usize, phase: usize, before: bool, after: bool) -> usize {
    with(|reducer| reducer.lttb(Buckets::new(size, phase), [before, after]))
}

#[unsafe(no_mangle)]
extern "C" fn spans(size: usize, phase: usize, ranged: bool) -> usize {
    with(|reducer| reducer.spans(Buckets::new(size, phase), ranged))
}

#[unsafe(no_mangle)]
extern "C" fn bars(size: usize, phase: usize, ranged: bool, step: f32) -> usize {
    with(|reducer| reducer.bars(Buckets::new(size, phase), ranged, step))
}

#[unsafe(no_mangle)]
extern "C" fn points() -> usize {
    with(|reducer| reducer.points())
}

const PAGE: usize = 1 << 16;

/// Hands out memory from the end of the heap and never takes any back. The
/// [`Reducer`]'s buffers are the only allocations and double when they grow, so
/// this wastes at most as much as they use, for a fraction of the code.
struct Bump(Single<usize>);

#[global_allocator]
static ALLOCATOR: Bump = Bump(Single(UnsafeCell::new(0)));

unsafe extern "C" {
    static __heap_base: u8;
}

unsafe impl GlobalAlloc for Bump {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        // SAFETY: see `Single`. The linker defines where free memory starts.
        let next = unsafe { &mut *self.0.0.get() };
        let start = (*next)
            .max(&raw const __heap_base as usize)
            .next_multiple_of(layout.align());
        let Some(end) = start.checked_add(layout.size()) else {
            return null_mut();
        };
        let missing = end.div_ceil(PAGE).saturating_sub(memory_size(0));
        if missing > 0 && memory_grow(0, missing) == usize::MAX {
            return null_mut();
        }
        *next = end;
        start as *mut u8
    }

    unsafe fn dealloc(&self, _: *mut u8, _: Layout) {}
}

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    unreachable()
}
