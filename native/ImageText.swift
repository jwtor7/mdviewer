import Foundation
import Vision

// Accept only the raster supplied on stdin. Never open a document or image path.
struct Line: Encodable {
    let text: String
    let x, y, width, height: CGFloat
}

let data = FileHandle.standardInput.readDataToEndOfFile()
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
if #available(macOS 13, *) {
    request.automaticallyDetectsLanguage = true
}
try VNImageRequestHandler(data: data, options: [:]).perform([request])
let lines = (request.results ?? []).prefix(1000).compactMap { observation -> Line? in
    guard let candidate = observation.topCandidates(1).first else { return nil }
    let box = observation.boundingBox.intersection(CGRect(x: 0, y: 0, width: 1, height: 1))
    guard !box.isEmpty else { return nil }
    // Vision measures from the bottom left, CSS from the top left.
    return Line(text: candidate.string, x: box.minX, y: 1 - box.maxY,
                width: box.width, height: box.height)
}
FileHandle.standardOutput.write(try JSONEncoder().encode(lines))
