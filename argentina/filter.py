"""Extract public driving road classes from Geofabrik, including referenced nodes."""
import osmium
import sys
types = "motorway trunk primary secondary tertiary motorway_link trunk_link primary_link secondary_link tertiary_link residential living_street unclassified".split()
roads = osmium.FileProcessor(sys.argv[1], osmium.osm.WAY).with_filter(
    osmium.filter.TagFilter(*[('highway',x) for x in types]))
with osmium.BackReferenceWriter(sys.argv[2],ref_src=sys.argv[1],overwrite=True) as writer:
    for way in roads:
        writer.add_way(way)
